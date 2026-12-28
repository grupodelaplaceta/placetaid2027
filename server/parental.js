// Control Parental: el tutor (18+) da de alta a un menor de 16 desde una aplicación autorizada y PlacetaID
// asigna el DIP al momento. El control de la cuenta lo lleva el tutor aquí, en PlacetaID (sección Familia). El tutor fija la contraseña al pedirla: llega cifrada
// con la clave pública de PlacetaID, así que la aplicación intermediaria no puede leerla. Sin DNI hasta los 16.
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { supabase } from './supabase.js'
import { sendParentalApprovedEmail } from './email.js'
import { decryptText, documentKeys } from './identity-document.js'
import { ageOn } from './registration.js'
import { generateDip, nameInitial, isValidEmail, isValidPassword } from './password-reset.js'
import { hashToken, isValidDip, normalizeDip, secureEquals } from './security.js'

// Cuenta Junior en PlacetaONE (titular el menor, cotitular el tutor). Idempotente allí; sin configurar no hace nada.
// Si falla no deshace el alta de la identidad: se reintenta al pulsar «revisada» en Control Parental.
async function openJuniorAccount({ dip, tutorDip, name, birthDate }) {
  const url = process.env.PLACETAONE_URL
  const key = process.env.PLACETAONE_API_KEY
  if (!url || !key) return 'not_configured'
  try {
    const response = await fetch(`${url.replace(/\/+$/, '')}/api/v1/bk/junior`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ dip, tutor_dip: tutorDip, nombre: name, nacimiento: birthDate }),
    })
    if (response.ok) return 'ready'
    console.error('[PlacetaID API] PlacetaONE no ha abierto la cuenta Junior:', response.status)
  } catch (error) { console.error('[PlacetaID API] PlacetaONE no responde:', error.message) }
  return 'failed'
}

// Órdenes del tutor sobre las cuentas Junior. PlacetaONE comprueba otra vez que ese DIP es el tutor principal.
async function tutorOrder(tutorDip, order) {
  const url = process.env.PLACETAONE_URL
  const key = process.env.PLACETAONE_API_KEY
  if (!url || !key) return null
  const response = await fetch(`${url.replace(/\/+$/, '')}/api/v1/bk/junior/tutor`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ ...order, tutor_dip: tutorDip }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error('PZ'), { pz: response.status === 422 ? String(body.error || '').slice(0, 200) : 'PlacetaONE no responde ahora.' })
  return body.resultado ?? true
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const IBAN = /^PZ-\d{4}-\d{4}$/
const limit = (value) => value === null || value === undefined || value === '' ? null : Number(value)
export function familyOrder(body = {}) {
  if (body.accion === 'control' && IBAN.test(body.iban) && typeof body.bloqueada === 'boolean') {
    const limits = [limit(body.limiteOperacion), limit(body.limiteDia), limit(body.limiteMes)]
    if (limits.some((value) => value !== null && !(Number.isFinite(value) && value >= 0 && value <= 100000))) return null
    return { accion: 'control', iban: body.iban, bloqueada: body.bloqueada, limiteOperacion: limits[0], limiteDia: limits[1], limiteMes: limits[2] }
  }
  if (body.accion === 'amigo' && UUID.test(body.id) && typeof body.aprobar === 'boolean') return { accion: 'amigo', id: body.id, aprobar: body.aprobar }
  if (body.accion === 'compra' && UUID.test(body.id) && typeof body.aprobar === 'boolean') return { accion: 'compra', id: body.id, aprobar: body.aprobar }
  if (body.accion === 'modo' && IBAN.test(body.iban) && typeof body.aprobar === 'boolean') return { accion: 'modo', iban: body.iban, aprobar: body.aprobar }
  if (body.accion === 'cuota' && IBAN.test(body.iban)) return { accion: 'cuota', iban: body.iban }
  return null
}

export const TUTOR_PROOF_MS = 30 * 60 * 1000
const MAX_MINORS = 6
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’·-]*$/u
const clean = (value) => String(value || '').normalize('NFC').trim().replace(/\s+/g, ' ')
// Aplicaciones (client_id) que pueden pedir altas. Vacío: nadie.
const allowedApps = () => String(process.env.PLACETAID_V27_PARENTAL_APPS || '').split(',').map((item) => item.trim()).filter(Boolean)

export function createParentalRoutes({ requireAdmin, requireUserSession, handleDbError, fail, calculateAge, userStatus }) {
  const router = Router()
  // Llegan desde los servidores de las aplicaciones: solo cuentan los fallos.
  const limiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 60, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false })

  async function person(column, value) {
    const { data, error } = await supabase.from('solicitantes').select('id,dip,nombre_real,email,fecha_nacimiento,edad,estado,lista_negra').eq(column, value).maybeSingle()
    if (error) throw error
    return data
  }
  async function activeAdult(user) {
    if (!user) return false
    const { data: controls, error } = await supabase.from('plid_v27_user_security').select('status').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    const age = calculateAge(user)
    return userStatus(user, controls) === 'active' && age !== null && age >= 18
  }
  const audit = async (event, target, details) => {
    const { error } = await supabase.from('plid_v27_audit').insert({ target_user_id: target, event_type: event, details })
    if (error) console.error('[PlacetaID API] Control Parental sin auditoría:', error.message)
  }

  // La aplicación se autentica y, además, el tutor tiene que haber entrado en ella con PlacetaID hace poco.
  async function appAndTutor(req, res) {
    const body = req.body || {}
    const { data: app, error } = await supabase.from('plid_v27_integrations').select('id,client_secret_hash,status').eq('client_id', String(body.client_id || '')).maybeSingle()
    if (error) throw error
    if (!app || app.status !== 'authorized' || !app.client_secret_hash || !secureEquals(hashToken(String(body.client_secret || '')), app.client_secret_hash)) {
      return void fail(res, 401, 'INVALID_CLIENT', 'La aplicación no está autorizada o sus credenciales no son válidas.')
    }
    if (!allowedApps().includes(String(body.client_id))) return void fail(res, 403, 'PARENTAL_NOT_ALLOWED', 'Esta aplicación no puede pedir altas de menores.')
    const dip = normalizeDip(body.tutor_dip)
    const tutor = isValidDip(dip) ? await person('dip', dip) : null
    if (!await activeAdult(tutor)) return void fail(res, 403, 'TUTOR_NOT_VALID', 'La persona tutora necesita una identidad activa y ser mayor de edad.')
    const { data: proofs, error: proofError } = await supabase.from('plid_v27_oauth_codes').select('consumed_at')
      .eq('user_id', tutor.id).eq('app_id', app.id).gt('consumed_at', new Date(Date.now() - TUTOR_PROOF_MS).toISOString()).limit(1)
    if (proofError) throw proofError
    if (!proofs.length) return void fail(res, 401, 'TUTOR_LOGIN_REQUIRED', 'La persona tutora tiene que volver a entrar con PlacetaID.')
    return { app, tutor }
  }

  router.post('/public/parental/requests', limiter, async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      const who = await appAndTutor(req, res)
      if (!who) return
      const body = req.body
      const name = clean(body.name)
      const surname = clean(body.surname)
      if (!NAME.test(name) || !NAME.test(surname) || name.length > 80 || surname.length > 120) return fail(res, 400, 'INVALID_PERSONAL_NAME', 'Revisa el nombre y los apellidos.')
      const age = ageOn(String(body.birth_date || ''))
      if (age === null) return fail(res, 400, 'INVALID_BIRTH_DATE', 'La fecha de nacimiento no es válida.')
      if (age >= 16) return fail(res, 400, 'NOT_A_MINOR', 'Con 16 años o más no se hace por Control Parental.')
      const terms = clean(body.terms_version).slice(0, 40)
      const privacy = clean(body.privacy_version).slice(0, 40)
      if (!terms || !privacy || body.declares_guardianship !== true) return fail(res, 400, 'ACCEPTANCE_REQUIRED', 'Faltan aceptaciones o la declaración de tutela.')

      const keys = documentKeys()
      if (!keys) return fail(res, 503, 'REGISTRATION_DISABLED', 'El alta está cerrada temporalmente.')
      const password = decryptText(keys, body.encrypted_password)
      if (!password || !isValidPassword(password)) return fail(res, 400, 'INVALID_PASSWORD', 'La contraseña necesita 8 caracteres o más, con letras y números, sin símbolos.')

      const { data: mine, error } = await supabase.from('plid_v27_parental_requests').select('name,surname,birth_date,status').eq('tutor_user_id', who.tutor.id)
      if (error) throw error
      const same = (row) => row.status !== 'rejected' && row.birth_date === body.birth_date && String(row.name).toLowerCase() === name.toLowerCase() && String(row.surname).toLowerCase() === surname.toLowerCase()
      if (mine.some(same)) return fail(res, 409, 'ALREADY_REQUESTED', 'Esta vinculación ya se había pedido.')
      if (mine.filter((row) => row.status !== 'rejected').length >= MAX_MINORS) return fail(res, 429, 'TOO_MANY_REQUESTS', 'Ya has llegado al máximo de menores a tu cargo.')

      const hash = await bcrypt.hash(password, 12)
      const stored = await supabase.from('plid_v27_parental_requests').insert({
        app_id: who.app.id, tutor_user_id: who.tutor.id, name, surname, birth_date: body.birth_date, password_hash: null,
        terms_version: terms, privacy_version: privacy, status: 'approving',
      }).select('id').single()
      if (stored.error?.code === '23505') return fail(res, 409, 'ALREADY_REQUESTED', 'Esta vinculación ya se había pedido.')
      if (stored.error) throw stored.error
      await audit('parental_requested', who.tutor.id, { app_id: who.app.id, terms_version: terms, privacy_version: privacy })
      let minor
      try {
        minor = await activate({ id: stored.data.id, name, surname, birth_date: body.birth_date }, hash)
      } catch (error) {
        await supabase.from('plid_v27_parental_requests').delete().eq('id', stored.data.id)
        throw error
      }
      await audit('parental_approved', minor.id, { tutor_user_id: who.tutor.id, request_id: stored.data.id })
      if (isValidEmail(who.tutor.email)) await sendParentalApprovedEmail({ to: who.tutor.email, dip: minor.dip, minorName: `${name} ${surname}` }).catch(() => {})
      const account = await openJuniorAccount({ dip: minor.dip, tutorDip: who.tutor.dip, name: `${name} ${surname}`, birthDate: body.birth_date })
      res.status(201).json({ ok: true, status: 'approved', dip: minor.dip, account })
    } catch (error) { handleDbError(res, error) }
  })

  // El tutor ve sus solicitudes y, cuando están aprobadas, el DIP del menor.
  router.post('/public/parental/requests/list', limiter, async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      const who = await appAndTutor(req, res)
      if (!who) return
      const { data, error } = await supabase.from('plid_v27_parental_requests').select('name,status,created_at,minor_user_id')
        .eq('tutor_user_id', who.tutor.id).order('created_at', { ascending: false }).limit(20)
      if (error) throw error
      const requests = []
      for (const row of data) {
        const minor = row.status === 'approved' && row.minor_user_id ? await person('id', row.minor_user_id) : null
        requests.push({ name: row.name, status: row.status === 'approving' ? 'pending' : row.status, createdAt: row.created_at, ...(minor ? { dip: minor.dip } : {}) })
      }
      res.json({ requests })
    } catch (error) { handleDbError(res, error) }
  })

  router.get('/admin/parental', requireAdmin, async (_req, res) => {
    try {
      const { data, error } = await supabase.from('plid_v27_parental_requests').select('id,status,name,surname,birth_date,created_at,last_reviewed_at,tutor_user_id,minor_user_id').order('created_at', { ascending: false }).limit(200)
      if (error) throw error
      const requests = []
      for (const row of data) {
        const [tutor, minor] = await Promise.all([person('id', row.tutor_user_id), row.minor_user_id ? person('id', row.minor_user_id) : null])
        requests.push({
          id: row.id, status: row.status, name: row.name, surname: row.surname, birthDate: row.birth_date,
          age: row.birth_date ? ageOn(row.birth_date) : null, createdAt: row.created_at, lastReviewedAt: row.last_reviewed_at,
          tutor: tutor ? { name: tutor.nombre_real, dip: tutor.dip } : null, minorDip: minor?.dip || null,
        })
      }
      res.json({ requests })
    } catch (error) { handleDbError(res, error) }
  })

  async function createMinor(row) {
    const fullName = `${row.name} ${row.surname}`
    const initial = nameInitial(row.name)
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const dip = generateDip(initial)
      if (await person('dip', dip)) continue
      const { data, error } = await supabase.from('solicitantes').insert({
        dip, alias: `PLID-${dip}`, placeid: `PLID-${dip}`, nombre_real: fullName, email: null,
        fecha_nacimiento: row.birth_date, edad: ageOn(row.birth_date), rol: 'visitante', estado: 'activo', lista_negra: 0,
      }).select('id,dip').single()
      if (error && error.code !== '23505') throw error
      if (data) return data
    }
    throw new Error('DIP_NOT_AVAILABLE')
  }

  // Crea la identidad del menor con la contraseña que puso el tutor y cierra la solicitud.
  async function activate(row, passwordHash) {
    const minor = await createMinor(row)
    try {
      const credential = await supabase.from('plid_v27_legacy_credentials').upsert({ user_id: minor.id, password_hash: passwordHash, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      if (credential.error) throw credential.error
      const done = await supabase.from('plid_v27_parental_requests')
        .update({ status: 'approved', minor_user_id: minor.id, decided_at: new Date().toISOString() }).eq('id', row.id)
      if (done.error) throw done.error
    } catch (error) {
      await supabase.from('solicitantes').delete().eq('id', minor.id)
      throw error
    }
    return minor
  }

  // Sección Familia del titular adulto.
  const family = async (req, res, order) => {
    res.set('Cache-Control', 'no-store')
    try {
      const tutor = await person('id', req.userId)
      if (!await activeAdult(tutor)) return fail(res, 403, 'TUTOR_NOT_VALID', 'Solo las personas adultas tienen menores a su cargo.')
      if (order) {
        const done = await tutorOrder(tutor.dip, order)
        if (done === null) return fail(res, 503, 'JUNIOR_ACCOUNTS_DISABLED', 'Las cuentas Junior todavía no están abiertas.')
        if (order.accion === 'cuota' && done.renewed === false) return fail(res, 409, 'FEE_NOT_PAID', 'No se ha podido pagar la cuota: revisa el saldo.')
        await audit('parental_order', tutor.id, { action: order.accion })
        return res.json({ ok: true })
      }
      const { data, error } = await supabase.from('plid_v27_parental_requests').select('name,surname,minor_user_id').eq('tutor_user_id', tutor.id).eq('status', 'approved')
      if (error) throw error
      const minors = []
      for (const row of data) {
        const minor = row.minor_user_id ? await person('id', row.minor_user_id) : null
        if (minor) minors.push({ name: `${row.name} ${row.surname}`, dip: minor.dip, age: calculateAge(minor), birthDate: minor.fecha_nacimiento })
      }
      // Sin PlacetaONE se siguen viendo los menores y sus DIP.
      const panel = () => tutorOrder(tutor.dip, { accion: 'panel' }).catch(() => undefined)
      let accounts = await panel()
      // Altas hechas antes de conectar PlacetaONE: se abre su cuenta ahora (allí es idempotente).
      if (Array.isArray(accounts) && accounts.length < minors.length) {
        for (const minor of minors) await openJuniorAccount({ dip: minor.dip, tutorDip: tutor.dip, name: minor.name, birthDate: minor.birthDate })
        accounts = await panel() ?? accounts
      }
      const accountsState = accounts === null ? 'not_connected' : Array.isArray(accounts) ? 'ready' : 'unavailable'
      res.json({ minors: minors.map(({ birthDate, ...minor }) => minor), accounts: Array.isArray(accounts) ? accounts : null, accountsState })
    } catch (error) {
      if (error.pz) return fail(res, 409, 'JUNIOR_ACCOUNT_REJECTED', error.pz)
      handleDbError(res, error)
    }
  }
  router.get('/public/family', requireUserSession, (req, res) => family(req, res))
  router.post('/public/family', limiter, requireUserSession, (req, res) => {
    const order = familyOrder(req.body)
    return order ? family(req, res, order) : fail(res, 400, 'INVALID_ORDER', 'Revisa los datos.')
  })

  // Supervisión mensual de las altas tuteladas.
  router.post('/admin/parental/:id/review', requireAdmin, async (req, res) => {
    try {
      const { data, error } = await supabase.from('plid_v27_parental_requests').update({ last_reviewed_at: new Date().toISOString() })
        .eq('id', req.params.id).eq('status', 'approved').select('minor_user_id,tutor_user_id,name,surname,birth_date').maybeSingle()
      if (error) throw error
      if (!data) return fail(res, 404, 'REQUEST_NOT_FOUND', 'No hay un alta aprobada con ese identificador.')
      await audit('parental_reviewed', data.minor_user_id, { request_id: req.params.id })
      const [tutor, minor] = await Promise.all([person('id', data.tutor_user_id), person('id', data.minor_user_id)])
      const account = tutor && minor ? await openJuniorAccount({ dip: minor.dip, tutorDip: tutor.dip, name: `${data.name} ${data.surname}`, birthDate: data.birth_date }) : 'failed'
      res.json({ ok: true, account })
    } catch (error) { handleDbError(res, error) }
  })
  return router
}
