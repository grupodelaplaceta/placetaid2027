// Control Parental: el tutor (18+) pide el alta de un menor de 16 desde una aplicación autorizada,
// Administración la aprueba y PlacetaID asigna el DIP. La contraseña la pone el tutor con un enlace de un solo uso.
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { supabase } from './supabase.js'
import { sendPasswordResetEmail } from './email.js'
import { ageOn } from './registration.js'
import { buildPasswordResetUrl, createPasswordResetExpiry, generateDip, hashPasswordResetToken, isValidEmail, makePasswordResetToken } from './password-reset.js'
import { hashToken, isValidDip, normalizeDip, secureEquals } from './security.js'

export const TUTOR_PROOF_MS = 30 * 60 * 1000
const MAX_PENDING = 6
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’·-]*$/u
const clean = (value) => String(value || '').normalize('NFC').trim().replace(/\s+/g, ' ')
// Aplicaciones (client_id) que pueden pedir altas. Vacío: nadie.
const allowedApps = () => String(process.env.PLACETAID_V27_PARENTAL_APPS || '').split(',').map((item) => item.trim()).filter(Boolean)

export function createParentalRoutes({ requireAdmin, handleDbError, fail, calculateAge, userStatus }) {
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

      const { data: mine, error } = await supabase.from('plid_v27_parental_requests').select('name,surname,birth_date,status').eq('tutor_user_id', who.tutor.id)
      if (error) throw error
      const same = (row) => row.status !== 'rejected' && row.birth_date === body.birth_date && String(row.name).toLowerCase() === name.toLowerCase() && String(row.surname).toLowerCase() === surname.toLowerCase()
      if (mine.some(same)) return fail(res, 409, 'ALREADY_REQUESTED', 'Esta vinculación ya se había pedido.')
      if (mine.filter((row) => row.status === 'pending').length >= MAX_PENDING) return fail(res, 429, 'TOO_MANY_REQUESTS', 'Hay demasiadas solicitudes pendientes.')

      const stored = await supabase.from('plid_v27_parental_requests').insert({
        app_id: who.app.id, tutor_user_id: who.tutor.id, name, surname, birth_date: body.birth_date,
        terms_version: terms, privacy_version: privacy, status: 'pending',
      })
      if (stored.error?.code === '23505') return fail(res, 409, 'ALREADY_REQUESTED', 'Esta vinculación ya se había pedido.')
      if (stored.error) throw stored.error
      await audit('parental_requested', who.tutor.id, { app_id: who.app.id, terms_version: terms, privacy_version: privacy })
      res.status(201).json({ ok: true, status: 'pending' })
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
      const { data, error } = await supabase.from('plid_v27_parental_requests').select('*').order('created_at', { ascending: false }).limit(200)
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

  async function claim(id, status) {
    const { data, error } = await supabase.from('plid_v27_parental_requests').update({ status }).eq('id', id).eq('status', 'pending').select('*').maybeSingle()
    if (error) throw error
    return data
  }
  const release = (id) => supabase.from('plid_v27_parental_requests').update({ status: 'pending' }).eq('id', id)

  async function createMinor(row) {
    const fullName = `${row.name} ${row.surname}`
    const initial = row.surname.split(' ').at(-1).normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 1) || 'X'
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

  router.post('/admin/parental/:id/approve', requireAdmin, async (req, res) => {
    res.set('Cache-Control', 'no-store')
    let claimed = false
    try {
      const row = await claim(req.params.id, 'approving')
      if (!row) return fail(res, 409, 'REQUEST_ALREADY_PROCESSED', 'La solicitud ya se había resuelto.')
      claimed = true
      const tutor = await person('id', row.tutor_user_id)
      if (!await activeAdult(tutor) || ageOn(row.birth_date) === null || ageOn(row.birth_date) >= 16) {
        await release(row.id)
        return fail(res, 409, 'REQUEST_NOT_VALID', 'El tutor ya no está activo o el menor ya tiene 16 años. Rechaza la solicitud.')
      }
      const minor = await createMinor(row)
      const done = await supabase.from('plid_v27_parental_requests')
        .update({ status: 'approved', minor_user_id: minor.id, decided_at: new Date().toISOString(), last_reviewed_at: new Date().toISOString() }).eq('id', row.id)
      if (done.error) {
        await supabase.from('solicitantes').delete().eq('id', minor.id)
        throw done.error
      }
      claimed = false
      await audit('parental_approved', minor.id, { tutor_user_id: tutor.id, request_id: row.id })

      // Enlace de un solo uso (48 h) para que el tutor ponga la contraseña. Si falla, se genera otro desde Identidades.
      const token = makePasswordResetToken()
      const expiresAt = createPasswordResetExpiry()
      const url = buildPasswordResetUrl(process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`, token)
      const byEmail = isValidEmail(tutor.email)
      const link = await supabase.from('plid_v27_password_reset_links').insert({ user_id: minor.id, token_hash: hashPasswordResetToken(token), expires_at: expiresAt, delivered_to: byEmail ? 'tutor_email' : 'admin_copy' })
      if (link.error) return res.status(201).json({ ok: true, dip: minor.dip, emailed: false })
      const mail = byEmail ? await sendPasswordResetEmail({ to: tutor.email, url, dip: minor.dip, userName: `${row.name} ${row.surname}`, adminName: 'Administración (Control Parental)' }).catch(() => ({ sent: false })) : { sent: false }
      res.status(201).json({ ok: true, dip: minor.dip, emailed: mail.sent, expiresAt, ...(mail.sent ? {} : { url }) })
    } catch (error) {
      if (claimed) await release(req.params.id)
      handleDbError(res, error)
    }
  })

  router.post('/admin/parental/:id/reject', requireAdmin, async (req, res) => {
    try {
      const row = await claim(req.params.id, 'rejected')
      if (!row) return fail(res, 409, 'REQUEST_ALREADY_PROCESSED', 'La solicitud ya se había resuelto.')
      const { error } = await supabase.from('plid_v27_parental_requests').update({ name: null, surname: null, birth_date: null, decided_at: new Date().toISOString() }).eq('id', row.id)
      if (error) throw error
      await audit('parental_rejected', row.tutor_user_id, { request_id: row.id })
      res.json({ ok: true })
    } catch (error) { handleDbError(res, error) }
  })

  // Supervisión mensual de las altas tuteladas.
  router.post('/admin/parental/:id/review', requireAdmin, async (req, res) => {
    try {
      const { data, error } = await supabase.from('plid_v27_parental_requests').update({ last_reviewed_at: new Date().toISOString() })
        .eq('id', req.params.id).eq('status', 'approved').select('minor_user_id').maybeSingle()
      if (error) throw error
      if (!data) return fail(res, 404, 'REQUEST_NOT_FOUND', 'No hay un alta aprobada con ese identificador.')
      await audit('parental_reviewed', data.minor_user_id, { request_id: req.params.id })
      res.json({ ok: true })
    } catch (error) { handleDbError(res, error) }
  })
  return router
}
