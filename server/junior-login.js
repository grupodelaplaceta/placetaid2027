// Menores con cuenta de Control Parental: en un aparato nuevo, la contraseña no basta. Confirma la persona tutora,
// aprobando en su PlacetaID o escribiendo el código de su Autentificador. Después el aparato queda de confianza.
// La solicitud pendiente es una fila «password» en estado «pending»: no hace falta cambiar la base.
import crypto from 'node:crypto'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { supabase } from './supabase.js'
import { decryptText, documentKeys } from './identity-document.js'
import { createPollToken, decryptSecret, hashToken, isValidDip, normalizeDip, secureEquals, verifyPollToken, verifyTotp } from './security.js'
import { pushToUser } from './push.js'

const TRUST_SECONDS = 365 * 24 * 60 * 60

const key = () => crypto.createHmac('sha256', process.env.PLID27_SESSION_SECRET).update('plid-junior-trust-v1').digest()
const sign = (body) => crypto.createHmac('sha256', key()).update(body).digest('base64url')

export async function tutorsOf(minorId) {
  const { data, error } = await supabase.from('plid_v27_parental_requests').select('tutor_user_id').eq('minor_user_id', minorId).eq('status', 'approved')
  if (error) throw error
  return [...new Set(data.map((row) => row.tutor_user_id))]
}

// Datos del alta aprobada: con ellos la aplicación abre la cuenta Junior en el banco. PlacetaID solo identifica.
async function guardianship(minorId) {
  const { data, error } = await supabase.from('plid_v27_parental_requests').select('tutor_user_id,name,surname,birth_date')
    .eq('minor_user_id', minorId).eq('status', 'approved').order('created_at', { ascending: true }).limit(1)
  if (error) throw error
  const row = data?.[0]
  if (!row) return null
  const tutor = await supabase.from('solicitantes').select('dip').eq('id', row.tutor_user_id).maybeSingle()
  if (tutor.error) throw tutor.error
  return tutor.data ? { tutorDip: tutor.data.dip, fullName: `${row.name} ${row.surname}`, birthDate: row.birth_date } : null
}

// El aparato de confianza deja de valer si cambia la contraseña del menor.
async function credentialMark(userId) {
  const { data, error } = await supabase.from('plid_v27_legacy_credentials').select('password_hash').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return hashToken(data?.password_hash || '').slice(0, 16)
}

export async function createTrustToken(userId) {
  const body = Buffer.from(JSON.stringify({ sub: userId, mark: await credentialMark(userId), exp: Math.floor(Date.now() / 1000) + TRUST_SECONDS })).toString('base64url')
  return `${body}.${sign(body)}`
}

export async function isTrusted(userId, token) {
  const [body, signature] = String(token || '').split('.')
  if (!body || !signature || !secureEquals(sign(body), signature)) return false
  const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  return data.sub === userId && data.exp > Date.now() / 1000 && data.mark === await credentialMark(userId)
}

export const notifyTutors = (tutors, requestId) => Promise.all(tutors.map((id) => pushToUser(id, 'auth_request', requestId)))

export const isWaitingForTutor = (request) => request.method === 'password' && request.status === 'pending'

// Lo que ve la persona tutora: solicitudes vivas de sus menores.
export async function pendingForTutor(tutorId) {
  const { data: minors, error } = await supabase.from('plid_v27_parental_requests').select('name,minor_user_id').eq('tutor_user_id', tutorId).eq('status', 'approved')
  if (error) throw error
  const names = new Map(minors.filter((row) => row.minor_user_id).map((row) => [row.minor_user_id, row.name]))
  if (!names.size) return []
  const { data, error: requestError } = await supabase.from('plid_v27_auth_requests').select('id,request_code,user_id,created_at,expires_at')
    .in('user_id', [...names.keys()]).eq('method', 'password').eq('status', 'pending').gt('expires_at', new Date().toISOString())
  if (requestError) throw requestError
  return data.map((row) => ({ id: row.id, code: row.request_code, name: names.get(row.user_id), createdAt: row.created_at, expiresAt: row.expires_at }))
}

// Aprueba o rechaza. Devuelve false si la solicitud no es de un menor suyo o ya no está pendiente.
export async function decideByTutor(tutorId, requestId, approve, how) {
  const { data: request, error } = await supabase.from('plid_v27_auth_requests').select('id,user_id,app_id,method,status,expires_at').eq('id', requestId).maybeSingle()
  if (error) throw error
  if (!request || !isWaitingForTutor(request) || Date.parse(request.expires_at) <= Date.now()) return false
  if (!(await tutorsOf(request.user_id)).includes(tutorId)) return false
  const { data: updated, error: updateError } = await supabase.from('plid_v27_auth_requests')
    .update({ status: approve ? 'authorized' : 'denied', completed_at: new Date().toISOString() })
    .eq('id', request.id).eq('status', 'pending').select('id').maybeSingle()
  if (updateError) throw updateError
  if (!updated) return false
  const { error: auditError } = await supabase.from('plid_v27_audit').insert({
    actor_user_id: tutorId, target_user_id: request.user_id, app_id: request.app_id,
    event_type: approve ? 'junior_login_approved' : 'junior_login_denied', details: { how },
  })
  if (auditError) throw auditError
  return true
}

// Entrada del menor desde la propia aplicación de Placeta Junior: no ve ninguna pantalla de PlacetaID. La aplicación
// manda la contraseña cifrada con la clave pública (no puede leerla) y solo recibe el DIP y el nombre.
export function createJuniorLoginRoutes({ fail, handleDbError, calculateAge, userStatus, recordEvent, tooManyFailures }) {
  const router = Router()
  // Todo llega desde el servidor de la aplicación: se limita por cuenta, no por dirección.
  const limiter = (limit, value) => rateLimit({ windowMs: 10 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => `jr:${String(req.body?.[value] || '')}` })

  async function person(column, value) {
    const { data, error } = await supabase.from('solicitantes').select('id,dip,nombre_real,fecha_nacimiento,edad,estado,lista_negra').eq(column, value).maybeSingle()
    if (error) throw error
    return data
  }
  async function active(user) {
    if (!user) return false
    const { data, error } = await supabase.from('plid_v27_user_security').select('status').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    return userStatus(user, data) === 'active'
  }
  // Solo las aplicaciones que también pueden pedir altas de menores.
  async function junior(req, res) {
    const { data: app, error } = await supabase.from('plid_v27_integrations').select('id,client_secret_hash,status').eq('client_id', String(req.body?.client_id || '')).maybeSingle()
    if (error) throw error
    if (!app || app.status !== 'authorized' || !app.client_secret_hash || !secureEquals(hashToken(String(req.body?.client_secret || '')), app.client_secret_hash)) {
      return void fail(res, 401, 'INVALID_CLIENT', 'La aplicación no está autorizada o sus credenciales no son válidas.')
    }
    const allowed = String(process.env.PLACETAID_V27_PARENTAL_APPS || '').split(',').map((item) => item.trim())
    if (!allowed.includes(String(req.body.client_id))) return void fail(res, 403, 'PARENTAL_NOT_ALLOWED', 'Esta aplicación no puede abrir cuentas de menores.')
    return app
  }
  async function complete(request) {
    // Un solo uso
    const { data: used, error } = await supabase.from('plid_v27_auth_requests').update({ status: 'expired' }).eq('id', request.id).eq('status', 'authorized').select('id').maybeSingle()
    if (error) throw error
    const user = used && await person('id', request.user_id)
    if (!user || !await active(user)) return null
    await supabase.from('plid_v27_audit').insert({ actor_user_id: user.id, target_user_id: user.id, app_id: request.app_id, event_type: 'identity_authenticated', details: { method: 'junior' } })
    return { stage: 'complete', dip: user.dip, name: String(user.nombre_real || '').split(' ')[0], trustToken: await createTrustToken(user.id), guardianship: await guardianship(user.id) }
  }
  async function current(req, res, app) {
    const id = String(req.body?.requestId || '')
    if (!verifyPollToken(id, String(req.body?.pollToken || ''))) return void fail(res, 401, 'INVALID_POLL_TOKEN', 'Vuelve a empezar.')
    const { data, error } = await supabase.from('plid_v27_auth_requests').select('id,user_id,app_id,method,status,expires_at').eq('id', id).maybeSingle()
    if (error) throw error
    if (!data || data.app_id !== app.id || data.status === 'expired' || Date.parse(data.expires_at) <= Date.now()) return void fail(res, 410, 'REQUEST_EXPIRED', 'La solicitud ha caducado. Empieza de nuevo.')
    return data
  }

  router.post('/public/junior/login', limiter(10, 'dip'), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      const app = await junior(req, res)
      if (!app) return
      const dip = normalizeDip(req.body.dip)
      const keys = documentKeys()
      if (!keys) return fail(res, 503, 'LOGIN_DISABLED', 'El acceso no está configurado en el servidor.')
      const password = decryptText(keys, req.body.encrypted_password)
      const wrong = () => fail(res, 401, 'INVALID_CREDENTIALS', 'El DIP o la contraseña no son correctos.')
      if (!isValidDip(dip) || !password || password.length > 256) return wrong()
      const user = await person('dip', dip)
      if (!user) return wrong()
      if (await tooManyFailures(user.id, 'junior_login_failed')) return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Demasiados intentos. Espera 15 minutos.')
      const { data: credential, error } = await supabase.from('plid_v27_legacy_credentials').select('password_hash').eq('user_id', user.id).maybeSingle()
      if (error) throw error
      if (!credential || !await bcrypt.compare(password, credential.password_hash) || !await active(user)) {
        await recordEvent(user.id, 'junior_login_failed')
        return wrong()
      }
      const age = calculateAge(user)
      if (age === null || age >= 16) return fail(res, 403, 'NOT_A_MINOR', 'Con 16 años o más se entra con PlacetaID.')
      const tutors = await tutorsOf(user.id)
      if (!tutors.length) return fail(res, 403, 'TUTOR_MISSING', 'A esta cuenta le falta su persona adulta.')
      const trusted = await isTrusted(user.id, req.body.trustToken)
      const { data: request, error: requestError } = await supabase.from('plid_v27_auth_requests').insert({
        request_code: crypto.randomBytes(4).toString('hex').toUpperCase(), user_id: user.id, app_id: app.id, method: 'password',
        status: trusted ? 'authorized' : 'pending', expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      }).select('id,user_id,app_id,request_code,expires_at').single()
      if (requestError) throw requestError
      if (trusted) return res.json(await complete(request))
      await notifyTutors(tutors, request.id)
      res.json({ stage: 'tutor_confirm', requestId: request.id, pollToken: createPollToken(request.id), confirmationCode: request.request_code, expiresAt: request.expires_at })
    } catch (error) { handleDbError(res, error) }
  })

  router.post('/public/junior/status', limiter(300, 'requestId'), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      const app = await junior(req, res)
      const request = app && await current(req, res, app)
      if (!request) return
      if (request.status !== 'authorized') return res.json({ stage: request.status === 'denied' ? 'denied' : 'waiting' })
      const done = await complete(request)
      if (!done) return fail(res, 410, 'REQUEST_EXPIRED', 'La solicitud ha caducado. Empieza de nuevo.')
      res.json(done)
    } catch (error) { handleDbError(res, error) }
  })

  // La persona tutora está al lado: su código de 6 cifras.
  router.post('/public/junior/tutor-code', limiter(10, 'requestId'), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      const app = await junior(req, res)
      const request = app && await current(req, res, app)
      if (!request) return
      const code = String(req.body.code || '')
      // Los intentos se cuentan en la cuenta del menor: pedir otra solicitud no los reinicia.
      if (await tooManyFailures(request.user_id, 'totp_failed')) return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Demasiados intentos. Espera 15 minutos.')
      if (/^\d{6}$/.test(code)) for (const tutorId of await tutorsOf(request.user_id)) {
        const tutor = await person('id', tutorId)
        const age = tutor ? calculateAge(tutor) : null
        if (age === null || age < 18 || !await active(tutor)) continue
        const { data: secret, error } = await supabase.from('plid_v27_authenticators').select('secret_encrypted,enabled').eq('user_id', tutorId).maybeSingle()
        if (error) throw error
        if (!secret?.enabled || !verifyTotp(decryptSecret(secret.secret_encrypted), code)) continue
        if (!await decideByTutor(tutorId, request.id, true, 'authenticator')) break
        return res.json({ stage: 'approved' })
      }
      await recordEvent(request.user_id, 'totp_failed')
      fail(res, 401, 'INVALID_TOTP', 'El código no es válido.')
    } catch (error) { handleDbError(res, error) }
  })
  return router
}
