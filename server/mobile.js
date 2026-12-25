// API de la app PlacetaID. El token del dispositivo lo genera el servidor y sus identificadores empiezan por
// «app27-»: los tokens antiguos, elegidos por el cliente, no valen aquí.
//  · Menores de 16: no vinculan (solo se identifican en la pasarela).
//  · 16 y 17: aprobar accesos y códigos.
//  · 18 o más: además firmas, votaciones y Familia.
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { supabase } from './supabase.js'
import { createRandomToken, decryptSecret, encryptSecret, hashToken, isValidDip, normalizeDip, verifyTotp } from './security.js'
import { createElectionRoutes } from './elections.js'
import { createParentalRoutes } from './parental.js'
import { appControl, blockOldApp } from './appVersion.js'
import { pushToUser } from './push.js'

// La misma versión que los textos de la app (Legal.kt) y la pasarela.
const LEGAL_VERSION = 'v27-2026-10'
const LIFETIME_MS = 365 * 24 * 60 * 60 * 1000
const FAILURE_WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
// Se compara siempre con algo para no revelar por el tiempo de respuesta si el DIP existe.
const DUMMY_HASH = bcrypt.hashSync('sin-cuenta', 12)

export const contentHash = (text) => createHash('sha256').update(String(text || '')).digest('hex')

function base32(bytes) {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('')
  return bits.match(/.{5}/g).map((group) => BASE32[parseInt(group, 2)]).join('')
}

// Contador en base de datos: los límites en memoria no se comparten entre instancias.
export async function tooManyFailures(userId, event) {
  const { data, error } = await supabase.from('plid_v27_audit').select('id').eq('target_user_id', userId).eq('event_type', event)
    .gt('created_at', new Date(Date.now() - FAILURE_WINDOW_MS).toISOString()).limit(MAX_FAILURES)
  if (error) throw error
  return data.length >= MAX_FAILURES
}

export async function recordEvent(userId, event, details = {}) {
  const { error } = await supabase.from('plid_v27_audit').insert({ actor_user_id: userId, target_user_id: userId, event_type: event, details, created_at: new Date().toISOString() })
  if (error) throw error
}

export function createMobileRoutes(deps) {
  const { handleDbError, fail, calculateAge, userStatus, listPendingAuthRequests, updateSignature } = deps
  const router = Router()
  const limiter = (limit) => rateLimit({ windowMs: 10 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false })
  const linkLimiter = limiter(10)
  const sensitiveLimiter = limiter(30)
  const route = (handler) => async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try { await handler(req, res) } catch (error) { handleDbError(res, error) }
  }

  async function userBy(column, value) {
    const { data, error } = await supabase.from('solicitantes').select('id,dip,alias,nombre_real,fecha_nacimiento,edad,rol,estado,lista_negra').eq(column, value).maybeSingle()
    if (error) throw error
    return data
  }
  async function isActive(user) {
    const { data, error } = await supabase.from('plid_v27_user_security').select('status').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    return userStatus(user, data) === 'active'
  }
  async function passwordMatches(userId, password) {
    const { data, error } = userId
      ? await supabase.from('plid_v27_legacy_credentials').select('password_hash').eq('user_id', userId).maybeSingle()
      : { data: null }
    if (error) throw error
    const ok = await bcrypt.compare(String(password || '').slice(0, 72), data?.password_hash || DUMMY_HASH)
    return Boolean(data) && ok
  }
  async function authenticator(userId) {
    const { data, error } = await supabase.from('plid_v27_authenticators').select('secret_encrypted,enabled').eq('user_id', userId).maybeSingle()
    if (error) throw error
    return data?.enabled ? data : null
  }

  const requireDevice = (minAge) => async (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    try {
      const token = String(req.get('x-device-token') || '')
      if (token.length < 32 || token.length > 128) return fail(res, 401, 'DEVICE_NOT_LINKED', 'Vincula este móvil para continuar.')
      const { data: device, error } = await supabase.from('plid_v27_devices').select('id,user_id,device_id,active,expires_at,revoked_at')
        .eq('session_token_hash', hashToken(token)).maybeSingle()
      if (error) throw error
      if (!device || !String(device.device_id).startsWith('app27-') || !device.active || device.revoked_at || Date.parse(device.expires_at) <= Date.now()) {
        return fail(res, 401, 'DEVICE_NOT_LINKED', 'Vincula este móvil para continuar.')
      }
      const user = await userBy('id', device.user_id)
      if (!user || !await isActive(user)) return fail(res, 403, 'IDENTITY_NOT_AVAILABLE', 'La identidad no está disponible.')
      const age = calculateAge(user)
      if (age !== null && age < 16) return fail(res, 403, 'MINOR_GATEWAY_ONLY', 'Con menos de 16 años solo se entra por la pasarela.')
      if (minAge && !(age >= minAge)) return fail(res, 403, 'ADULT_ONLY', 'Solo disponible para mayores de edad.')
      Object.assign(req, { userId: user.id, appUser: user, appAge: age, device })
      next()
    } catch (error) { handleDbError(res, error) }
  }

  router.get('/app/version', async (_req, res) => { res.set('Cache-Control', 'no-store').json(await appControl()) })
  router.use('/app', blockOldApp)

  router.post('/app/link', linkLimiter, route(async (req, res) => {
    const dip = normalizeDip(req.body?.dip)
    if (!isValidDip(dip) || req.body?.acceptTerms !== true || req.body?.legalVersion !== LEGAL_VERSION) return fail(res, 400, 'INVALID_LINK', 'Escribe tu DIP y acepta los términos y la privacidad.')
    const user = await userBy('dip', dip)
    if (user && await tooManyFailures(user.id, 'app_link_failed')) return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Demasiados intentos. Espera 15 minutos.')
    const passwordOk = await passwordMatches(user?.id, req.body?.password)
    if (!passwordOk || !await isActive(user)) {
      if (user) await recordEvent(user.id, 'app_link_failed')
      return fail(res, 401, 'INVALID_CREDENTIALS', 'DIP o contraseña incorrectos.')
    }
    const age = calculateAge(user)
    if (age === null || age < 16) return fail(res, 403, 'MINOR_GATEWAY_ONLY', 'Con menos de 16 años no se puede vincular la app: se entra por la pasarela.')
    const factor = await authenticator(user.id)
    if (factor) {
      const code = String(req.body?.totp || '')
      if (!code) return fail(res, 401, 'TOTP_REQUIRED', 'Escribe también el código de tu Autentificador.')
      if (!verifyTotp(decryptSecret(factor.secret_encrypted), code)) {
        await recordEvent(user.id, 'app_link_failed')
        return fail(res, 401, 'INVALID_TOTP', 'El código no es válido.')
      }
    }
    const token = createRandomToken(32)
    const { data: device, error } = await supabase.from('plid_v27_devices').insert({
      user_id: user.id, device_id: `app27-${randomUUID()}`, device_name: String(req.body?.deviceName || 'Móvil').trim().slice(0, 100) || 'Móvil',
      method: 'mobile', session_token_hash: hashToken(token), active: true, revoked_at: null,
      expires_at: new Date(Date.now() + LIFETIME_MS).toISOString(), last_seen_at: new Date().toISOString(),
    }).select('id').single()
    if (error) throw error
    const accepted = await supabase.from('plid_v27_legal_acceptances').upsert(
      ['terms', 'privacy'].map((document_type) => ({ user_id: user.id, document_type, version: LEGAL_VERSION, context: 'device' })),
      { onConflict: 'user_id,document_type,version', ignoreDuplicates: true },
    )
    if (accepted.error) throw accepted.error
    await recordEvent(user.id, 'device_linked', { method: 'mobile', app: 'placetaid-android' })
    await pushToUser(user.id, 'dispositivo', device.id, { except: device.id })
    res.status(201).json({ deviceToken: token, dip: user.dip })
  }))

  router.get('/app/me', requireDevice(), route(async (req, res) => {
    const adult = req.appAge >= 18
    res.json({
      dip: req.appUser.dip, name: req.appUser.nombre_real || req.appUser.alias || req.appUser.dip, adult,
      features: adult ? ['accesos', 'codigos', 'firmas', 'votaciones', 'familia'] : ['accesos', 'codigos'],
      authenticator: Boolean(await authenticator(req.userId)),
    })
  }))

  router.get('/app/requests', requireDevice(), route(async (req, res) => {
    res.json({ requests: await listPendingAuthRequests(req.userId, req.appUser.dip) })
  }))

  router.put('/app/push-token', requireDevice(), route(async (req, res) => {
    const token = String(req.body?.token || '')
    if (token.length < 20 || token.length > 4096) return fail(res, 400, 'INVALID_PUSH_TOKEN', 'Token de avisos no válido.')
    // Un móvil que cambia de cuenta deja de recibir los avisos de la anterior.
    const removed = await supabase.from('plid_v27_push_tokens').delete().eq('token', token)
    if (removed.error) throw removed.error
    const { error } = await supabase.from('plid_v27_push_tokens').upsert({ device_id: req.device.id, token, updated_at: new Date().toISOString() }, { onConflict: 'device_id' })
    if (error) throw error
    res.json({ ok: true })
  }))

  async function revoke(deviceRowId, userId) {
    const { data, error } = await supabase.from('plid_v27_devices').update({ active: false, revoked_at: new Date().toISOString() })
      .eq('id', deviceRowId).eq('user_id', userId).select('id').maybeSingle()
    if (error) throw error
    if (data) await supabase.from('plid_v27_push_tokens').delete().eq('device_id', data.id)
    return Boolean(data)
  }

  router.get('/app/devices', requireDevice(), route(async (req, res) => {
    const { data, error } = await supabase.from('plid_v27_devices').select('id,device_name,method,last_seen_at')
      .eq('user_id', req.userId).eq('active', true).is('revoked_at', null)
    if (error) throw error
    res.json({ devices: data.map((row) => ({ id: row.id, name: row.device_name, method: row.method, lastSeenAt: row.last_seen_at, current: row.id === req.device.id })) })
  }))

  router.delete('/app/devices/:id', requireDevice(), route(async (req, res) => {
    const id = req.params.id === 'current' ? req.device.id : String(req.params.id)
    if (!/^[\w-]{1,64}$/.test(id) || !await revoke(id, req.userId)) return fail(res, 404, 'DEVICE_NOT_FOUND', 'No se encontró el dispositivo.')
    await recordEvent(req.userId, 'device_unlinked')
    res.json({ ok: true })
  }))

  // Autentificador: el secreto sale una sola vez y la app lo guarda cifrado. Pide la contraseña otra vez.
  router.post('/app/authenticator', sensitiveLimiter, requireDevice(), route(async (req, res) => {
    if (await tooManyFailures(req.userId, 'app_link_failed')) return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Demasiados intentos. Espera 15 minutos.')
    if (!await passwordMatches(req.userId, req.body?.password)) {
      await recordEvent(req.userId, 'app_link_failed')
      return fail(res, 401, 'INVALID_CREDENTIALS', 'La contraseña no es correcta.')
    }
    if (await authenticator(req.userId) && req.body?.replace !== true) return fail(res, 409, 'AUTHENTICATOR_EXISTS', 'Ya tienes un Autentificador. Si lo sustituyes, el anterior deja de funcionar.')
    const secret = base32(randomBytes(20))
    const { error } = await supabase.from('plid_v27_authenticators').upsert({ user_id: req.userId, secret_encrypted: encryptSecret(secret), enabled: true, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) throw error
    await recordEvent(req.userId, 'authenticator_enrolled', { app: 'placetaid-android' })
    res.status(201).json({ secret })
  }))

  // ── Firmas ──
  async function documentsFor(dip) {
    const { data, error } = await supabase.from('rsp_documentos').select('*').order('creado_en', { ascending: false }).limit(1000)
    if (error) throw error
    return data.flatMap((doc) => {
      const mine = (Array.isArray(doc.destinatarios) ? doc.destinatarios : []).find((item) => normalizeDip(item.dip) === dip)
      if (!mine) return []
      // De los demás destinatarios no sale nada.
      return [{ id: doc.id, title: doc.titulo, type: doc.tipo, content: doc.contenido || '', hash: contentHash(doc.contenido), createdAt: doc.creado_en, status: mine.firmado ? 'firmado' : mine.rechazado ? 'rechazado' : 'pendiente' }]
    })
  }

  router.get('/app/documents', requireDevice(18), route(async (req, res) => {
    res.json({ documents: await documentsFor(req.appUser.dip) })
  }))

  router.post('/app/documents/:id/:action', sensitiveLimiter, requireDevice(18), route(async (req, res) => {
    const { id, action } = req.params
    if (!['sign', 'reject'].includes(action)) return fail(res, 404, 'NOT_FOUND', 'Operación desconocida.')
    const doc = (await documentsFor(req.appUser.dip)).find((item) => item.id === id)
    if (!doc) return fail(res, 404, 'DOCUMENT_NOT_FOUND', 'No se encontró el documento.')
    if (req.body?.hash !== doc.hash) return fail(res, 409, 'DOCUMENT_CHANGED', 'El documento ha cambiado. Vuelve a leerlo.')
    req.body = { dip: req.appUser.dip }
    await updateSignature(req, res, action === 'reject')
    if (res.statusCode < 300) await recordEvent(req.userId, action === 'sign' ? 'document_signed' : 'document_rejected', { document: id, sha256: doc.hash, device: req.device.id })
  }))

  // Votaciones y Familia: las mismas reglas que en la web, entrando con el dispositivo.
  const asAdult = { ...deps, requireUserSession: requireDevice(18) }
  router.use('/app', createElectionRoutes(asAdult), createParentalRoutes(asAdult))

  return router
}
