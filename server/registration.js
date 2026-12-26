// Alta pública: crea una identidad activa con DIP y contraseña. Con PLACETAID_V27_REGISTRATION_EMAIL=true
// exige además confirmar el correo con un código.
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { supabase } from './supabase.js'
import { altaConCorreo, comprobarCodigo, gastarCodigo, normalizarCorreo, pedirCodigo } from './correo/codigos.js'
import { isValidEmail } from './password-reset.js'
import { generateDip, isValidPassword } from './password-reset.js'
import { decryptDocument, documentKeys } from './identity-document.js'

export const MIN_REGISTRATION_AGE = 16
const DEFAULT_ORIGINS = 'https://www.laplaceta.org,https://laplaceta.org,https://grupodelaplaceta27.vercel.app'
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’·-]*$/u

const fail = (res, status, error, message) => res.status(status).json({ error, message })
const clean = (value) => String(value || '').normalize('NFC').trim().replace(/\s+/g, ' ')

export function ageOn(birthDate, today = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null
  const birth = new Date(`${birthDate}T00:00:00Z`)
  if (Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== birthDate || birth > today) return null
  const before = today.getUTCMonth() < birth.getUTCMonth() || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())
  const age = today.getUTCFullYear() - birth.getUTCFullYear() - (before ? 1 : 0)
  return age <= 120 ? age : null
}

// Los términos y la privacidad de PlacetaID se aceptan en la pasarela, donde se muestran, en el primer acceso.
export function createRegistrationRoutes() {
  const router = Router()
  const allowedOrigins = () => String(process.env.PLACETAID_V27_REGISTRATION_ORIGINS || DEFAULT_ORIGINS).split(',').map((item) => item.trim()).filter(Boolean)
  // Solo las webs autorizadas (y la propia PlacetaID) pueden dar altas desde un navegador.
  const cors = (req, res, next) => {
    const origin = req.get('origin')
    res.vary('Origin')
    if (origin && origin !== `${req.protocol}://${req.get('host')}`) {
      if (!allowedOrigins().includes(origin)) return fail(res, 403, 'ORIGIN_NOT_ALLOWED', 'Esta web no puede dar de alta cuentas.')
      res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' })
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204)
    next()
  }
  const limiter = rateLimit({
    windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
    handler: (req, res) => fail(res, 429, 'REGISTRATION_RATE_LIMITED', 'Demasiados intentos. Prueba de nuevo más tarde.'),
  })

  router.options('/public/register', cors)
  // Clave pública con la que el navegador cifra el DNI/NIE.
  router.get('/public/register/key', cors, (req, res) => {
    res.set('Cache-Control', 'no-store')
    const keys = documentKeys()
    if (!keys) return fail(res, 503, 'REGISTRATION_DISABLED', 'El alta está cerrada temporalmente.')
    res.json({ publicKey: keys.publicKey, emailRequired: altaConCorreo() })
  })

  router.options('/public/register/email-code', cors)
  const codeLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
    handler: (req, res) => fail(res, 429, 'REGISTRATION_RATE_LIMITED', 'Demasiados intentos. Prueba de nuevo más tarde.'),
  })
  router.post('/public/register/email-code', cors, codeLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (!altaConCorreo() || process.env.PLACETAID_V27_REGISTRATION_ENABLED === 'false') return fail(res, 403, 'REGISTRATION_DISABLED', 'El alta está cerrada temporalmente.')
    if (req.body?.website) return fail(res, 400, 'REGISTRATION_REJECTED', 'No se pudo completar el alta.')
    const email = normalizarCorreo(req.body?.email)
    if (!isValidEmail(email) || email.length > 254) return fail(res, 400, 'INVALID_EMAIL', 'Revisa el correo.')
    try {
      const problem = await pedirCodigo(email)
      if (problem === 'EMAIL_UNAVAILABLE') return fail(res, 503, problem, 'Ahora no se pueden enviar correos.')
      if (problem) return fail(res, 429, problem, 'Espera un poco antes de pedir otro código.')
      res.status(202).json({ ok: true })
    } catch (error) {
      console.error('[PlacetaID API] Código de alta:', error.message)
      fail(res, 500, 'REGISTRATION_FAILED', 'No se pudo enviar el código.')
    }
  })

  router.post('/public/register', cors, limiter, async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (process.env.PLACETAID_V27_REGISTRATION_ENABLED === 'false') return fail(res, 403, 'REGISTRATION_DISABLED', 'El alta está cerrada temporalmente.')
    const body = req.body || {}
    if (body.website) return fail(res, 400, 'REGISTRATION_REJECTED', 'No se pudo completar el alta.') // campo trampa para bots
    const name = clean(body.name)
    const surname = clean(body.surname)
    const fullName = `${name} ${surname}`
    if (!NAME.test(name) || !NAME.test(surname) || name.length > 80 || surname.length > 120 || fullName.length > 160) return fail(res, 400, 'INVALID_PERSONAL_NAME', 'Revisa el nombre y los apellidos.')
    const birthDate = String(body.birthDate || '')
    const age = ageOn(birthDate)
    if (age === null) return fail(res, 400, 'INVALID_BIRTH_DATE', 'La fecha de nacimiento no es válida.')
    if (age < MIN_REGISTRATION_AGE) return fail(res, 403, 'PARENTAL_CONTROL_REQUIRED', 'Con menos de 16 años el alta se hace a través de Control Parental.')
    const password = typeof body.password === 'string' ? body.password : ''
    if (!isValidPassword(password)) return fail(res, 400, 'INVALID_PASSWORD', 'La contraseña necesita 8 caracteres o más, con letras y números, sin símbolos.')
    if (body.acceptPrivacy !== true) return fail(res, 400, 'PRIVACY_ACCEPTANCE_REQUIRED', 'Debes aceptar la política de privacidad.')

    const keys = documentKeys()
    if (!keys) return fail(res, 503, 'REGISTRATION_DISABLED', 'El alta está cerrada temporalmente.')
    const document = decryptDocument(keys, body.encryptedDocument)
    if (!document) return fail(res, 400, 'INVALID_DOCUMENT', 'Revisa el DNI o NIE.')
    const documentHash = keys.hash(document)
    const duplicated = () => fail(res, 409, 'DOCUMENT_ALREADY_REGISTERED', 'Ya existe una cuenta con ese DNI o NIE.')

    const email = altaConCorreo() ? normalizarCorreo(body.email) : null
    if (email !== null && !isValidEmail(email)) return fail(res, 400, 'INVALID_EMAIL', 'Revisa el correo.')

    // El DIP termina con la inicial del último apellido.
    const initial = surname.split(' ').at(-1).normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 1) || 'X'
    try {
      const { data: known, error: documentError } = await supabase.from('plid_v27_identity_documents').select('user_id').eq('document_hash', documentHash).maybeSingle()
      if (documentError) throw documentError
      if (known) return duplicated()
      if (email && !(await comprobarCodigo(email, body.emailCode))) return fail(res, 400, 'INVALID_EMAIL_CODE', 'El código no es correcto o ha caducado.')
      const passwordHash = await bcrypt.hash(password, 12)
      let user = null
      for (let attempt = 0; attempt < 5 && !user; attempt += 1) {
        const dip = generateDip(initial)
        const { data: taken, error: lookupError } = await supabase.from('solicitantes').select('id').eq('dip', dip).maybeSingle()
        if (lookupError) throw lookupError
        if (taken) continue
        const { data, error } = await supabase.from('solicitantes').insert({
          dip, alias: `PLID-${dip}`, placeid: `PLID-${dip}`, nombre_real: fullName, email,
          fecha_nacimiento: birthDate, edad: age, rol: process.env.PLACETAID_V27_REGISTRATION_ROLE === 'miembro' ? 'miembro' : 'visitante',
          estado: 'activo', lista_negra: 0,
        }).select('id,dip').single()
        if (error && error.code !== '23505') throw error
        user = data
      }
      if (!user) return fail(res, 503, 'DIP_NOT_AVAILABLE', 'No se pudo asignar un DIP. Inténtalo de nuevo.')

      // La restricción única cubre dos altas simultáneas con el mismo documento.
      const stored = await supabase.from('plid_v27_identity_documents').insert({ user_id: user.id, document_hash: documentHash })
      if (stored.error) {
        await supabase.from('solicitantes').delete().eq('id', user.id)
        if (stored.error.code === '23505') return duplicated()
        throw stored.error
      }

      const credential = await supabase.from('plid_v27_legacy_credentials').upsert({ user_id: user.id, password_hash: passwordHash, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      if (credential.error) {
        // Sin contraseña la cuenta no sirve: se deshace el alta.
        await supabase.from('solicitantes').delete().eq('id', user.id)
        throw credential.error
      }
      const { error: auditError } = await supabase.from('plid_v27_audit').insert({ target_user_id: user.id, event_type: 'identity_self_registered', details: { origin: req.get('origin') || null } })
      if (auditError) console.error('[PlacetaID API] Alta creada sin auditoría:', auditError.message)
      if (email) await gastarCodigo(email)
      res.status(201).json({ ok: true, dip: user.dip })
    } catch (error) {
      console.error('[PlacetaID API] Alta fallida:', error.code || '', error.message)
      fail(res, 500, 'REGISTRATION_FAILED', 'No se pudo completar el alta.')
    }
  })
  return router
}
