// Pruebas de extremo a extremo de la pasarela contra un Supabase simulado.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
Object.assign(process.env, {
  SUPABASE_URL: db.url,
  SUPABASE_SERVICE_KEY: 'test-service-key',
  PLID27_SESSION_SECRET: 's'.repeat(40),
  PLID27_ENCRYPTION_KEY: 'e'.repeat(40),
  PLACETAID_V27_ADMIN_KEY: 'clave-admin-de-prueba',
  PLACETAID_V27_DEVICE_KEY: '', // sin puente PL26: se verifica el hash local
})
const { createApp } = await import('./app.js')
const { encryptSecret, hashToken } = await import('./security.js')

const DIP = '12345678Z'
const PASSWORD = 'Abcdef12'
const CALLBACK = 'https://app.example.test/callback'
let server, base, address = 0

before(async () => {
  server = createApp({ trustProxy: 1 }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })

beforeEach(async () => {
  for (const key of Object.keys(db.tables)) delete db.tables[key]
  Object.assign(db.tables, {
    solicitantes: [{ id: 1, dip: DIP, nombre_real: 'Lucía Ríos', email: 'l@example.test', fecha_nacimiento: '1990-01-01', rol: 'miembro', estado: 'activo', lista_negra: 0 }],
    plid_v27_legacy_credentials: [{ user_id: 1, password_hash: await bcrypt.hash(PASSWORD, 4) }],
    plid_v27_legal_acceptances: ['terms', 'privacy'].map((document_type) => ({ user_id: 1, document_type, version: 'v27-2026-10' })),
    plid_v27_integrations: [{ id: 'app-1', client_id: 'plid27_test', client_secret_hash: hashToken('secreto'), name: 'Nexe', status: 'authorized', min_age: 0, allowed_roles: ['miembro'], redirect_uris: [CALLBACK], scopes: { dip: 'required' } }],
    plid_v27_services: [{ id: 'svc-1', app_id: 'app-1', service_key: 'general', name: 'General', enabled: true, min_age: 0, allowed_roles: ['miembro'] }],
  })
})

const setScopes = (scopes) => { db.tables.plid_v27_integrations[0].scopes = scopes }

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  address += 1 // cada petición simula un cliente distinto para no agotar los límites
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.${address >> 8}.${address & 255}`, ...headers }, body: body && JSON.stringify(body) })
  return { status: response.status, headers: response.headers, body: await response.json() }
}
const login = () => call('/public/password-authenticate', { method: 'POST', body: { dip: DIP, password: PASSWORD, clientId: 'plid27_test', redirectUri: CALLBACK, serviceKey: 'general', state: 'x'.repeat(400) } })
const exchange = (redirectUrl) => call('/public/exchange', { method: 'POST', body: { client_id: 'plid27_test', client_secret: 'secreto', code: new URL(redirectUrl).searchParams.get('code'), redirect_uri: CALLBACK } })
const consent = (step, decision, token = step.pollToken) => call('/public/consents', { method: 'POST', headers: { 'X-PLID-Poll-Token': token }, body: { requestId: step.requestId, field: 'dip', decision } })

test('DIP obligatorio: se devuelve en el canje sin pedir consentimiento y queda auditado', async () => {
  const result = await login()
  assert.equal(result.body.stage, 'complete')
  assert.equal(new URL(result.body.redirectUrl).searchParams.get('state'), 'x'.repeat(400))
  const exchanged = await exchange(result.body.redirectUrl)
  assert.equal(exchanged.body.claims.dip, DIP)
  assert.equal(db.tables.plid_v27_consents?.length || 0, 0)
  assert.ok(db.tables.plid_v27_audit.some((row) => row.event_type === 'required_data_disclosed'))
  assert.equal((await exchange(result.body.redirectUrl)).status, 400, 'el código es de un solo uso')
})

test('DIP obligatorio: un rechazo anterior no lo retiene', async () => {
  db.tables.plid_v27_consents = [{ user_id: 1, app_id: 'app-1', field: 'dip', status: 'denied', updated_at: new Date().toISOString() }]
  const result = await login()
  assert.equal((await exchange(result.body.redirectUrl)).body.claims.dip, DIP)
})

for (const [decision, expected] of [['granted', DIP], ['denied', undefined]]) {
  test(`DIP «si acepta»: decisión ${decision}`, async () => {
    setScopes({ dip: true })
    const step = (await login()).body
    assert.equal(step.stage, 'consent_required')
    assert.equal((await consent(step, decision, 'falso')).status, 401)
    const done = (await consent(step, decision)).body
    assert.equal((await exchange(done.redirectUrl)).body.claims.dip, expected)
  })
}

test('comprobante de identidad: solo con DIP, no vale como sesión y respeta el bloqueo', async () => {
  const exchanged = (await exchange((await login()).body.redirectUrl)).body
  const verify = (proof) => call('/public/identity-proof/verify', { method: 'POST', body: { proof } })
  assert.equal((await verify(exchanged.identity_proof)).body.dip, DIP)
  assert.equal((await verify(`${exchanged.identity_proof}x`)).status, 401)
  assert.equal((await verify('a.b.c')).status, 401)
  const bearer = { Authorization: `Bearer ${exchanged.identity_proof}` }
  assert.equal((await call('/auth/session', { headers: bearer })).status, 401)
  assert.equal((await call('/admin/apps', { headers: bearer })).status, 401)
  db.tables.solicitantes[0].lista_negra = 1
  assert.equal((await verify(exchanged.identity_proof)).status, 401)
})

test('DIP «nunca»: no se devuelve', async () => {
  setScopes({ dip: false })
  const result = await login()
  const sin = (await exchange(result.body.redirectUrl)).body
  assert.equal(sin.claims.dip, undefined)
  assert.equal(sin.identity_proof, undefined)
})

test('la vista previa anuncia el DIP obligatorio', async () => {
  const preview = await call(`/public/authorize/preview?client_id=plid27_test&redirect_uri=${encodeURIComponent(CALLBACK)}`)
  assert.deepEqual(preview.body.disclosure.required, ['dip'])
  assert.deepEqual(preview.body.disclosure.optional, [])
})

test('Autentificador: exige pollToken y la solicitud solo se completa una vez', async () => {
  const secret = 'JBSWY3DPEHPK3PXP'
  db.tables.plid_v27_devices = [{ id: 'd1', user_id: 1, method: 'authenticator', active: true, revoked_at: null, expires_at: '2999-01-01T00:00:00Z' }]
  db.tables.plid_v27_authenticators = [{ user_id: 1, enabled: true, secret_encrypted: encryptSecret(secret) }]
  const identified = (await call('/public/identify', { method: 'POST', body: { dip: DIP, clientId: 'plid27_test', redirectUri: CALLBACK } })).body
  assert.equal(identified.method, 'authenticator')

  // TOTP de referencia (RFC 6238) calculado de forma independiente.
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const digest = createHmac('sha1', Buffer.from('48656c6c6f21deadbeef', 'hex')).update(counter).digest()
  const offset = digest.at(-1) & 15
  const code = String((digest.readUInt32BE(offset) & 0x7fffffff) % 1e6).padStart(6, '0')

  const done = await call('/public/authenticate', { method: 'POST', body: { requestId: identified.requestId, code } })
  assert.equal(done.status, 200)
  assert.equal(done.body.stage, 'complete')
  const path = `/public/auth-requests/${identified.requestId}`
  assert.equal((await call(path)).status, 401)
  assert.equal((await call(path, { headers: { 'X-PLID-Poll-Token': identified.pollToken } })).status, 410)
  assert.equal(db.tables.plid_v27_oauth_codes.length, 1)
})

test('Administración valida la política y el titular no puede revocar un dato obligatorio', async () => {
  const session = await call('/admin/session', { method: 'POST', body: { key: 'clave-admin-de-prueba' } })
  const headers = { Authorization: `Bearer ${session.body.token}` }
  const patch = (body) => call('/admin/apps/app-1', { method: 'PATCH', headers, body })
  assert.equal((await patch({ scopes: { email: 'required' } })).status, 400)
  assert.equal((await patch({ redirect_uris: ['http://malo.example.test'] })).status, 400)
  const saved = await patch({ scopes: { dip: 'required' } })
  assert.equal(saved.body.scopes.dip, 'required')
  assert.equal(saved.body.services.length, 1)

  db.tables.plid_v27_sessions = [{ token_hash: hashToken('sesion'), user_id: 1, expires_at: '2999-01-01T00:00:00Z', revoked_at: null }]
  const revoke = await call('/public/session/consents', { method: 'PATCH', headers: { Cookie: 'plid_v27=sesion' }, body: { appId: 'app-1', field: 'dip', decision: 'revoked' } })
  assert.equal(revoke.body.error, 'FIELD_REQUIRED')
})

test('cargar la pasarela no consume los intentos de contraseña', async () => {
  const headers = { 'X-Forwarded-For': '203.0.113.9' }
  for (let index = 0; index < 10; index += 1) await call(`/public/authorize/preview?client_id=plid27_test&redirect_uri=${encodeURIComponent(CALLBACK)}`, { headers })
  const result = await call('/public/password-authenticate', { method: 'POST', headers, body: { dip: DIP, password: PASSWORD } })
  assert.equal(result.status, 200)
})

test('la contraseña de v27 manda: el sistema antiguo no la rechaza ni la pisa', async () => {
  const { createServer } = await import('node:http')
  let calls = 0
  // Sistema antiguo que sigue aceptando únicamente la contraseña vieja.
  const oldHash = await bcrypt.hash('Antigua12', 4)
  const legacy = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => { raw += chunk })
    req.on('end', () => {
      calls += 1
      const ok = JSON.parse(raw).password === 'Antigua12'
      res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(ok ? { ok: true, passwordHash: oldHash } : { ok: false }))
    })
  })
  await new Promise((resolve) => legacy.listen(0, '127.0.0.1', resolve))
  Object.assign(process.env, { PLACETAID_V27_DEVICE_KEY: 'k'.repeat(40), PLACETAID_V27_LEGACY_AUTH_URL: `http://127.0.0.1:${legacy.address().port}` })
  try {
    const enter = (password) => call('/public/password-authenticate', { method: 'POST', body: { dip: DIP, password, clientId: 'plid27_test', redirectUri: CALLBACK, serviceKey: 'general' } })
    assert.equal((await enter(PASSWORD)).status, 200)
    assert.equal((await enter('Antigua12')).status, 401)
    assert.equal((await enter(PASSWORD)).status, 200)
    assert.equal(calls, 0)
    // Sin contraseña en v27 todavía se importa la del sistema antiguo.
    db.tables.plid_v27_legacy_credentials = []
    assert.equal((await enter('Antigua12')).status, 200)
    assert.equal(calls, 1)
  } finally {
    process.env.PLACETAID_V27_DEVICE_KEY = ''
    delete process.env.PLACETAID_V27_LEGACY_AUTH_URL
    legacy.close()
  }
})

test('sin contraseña previa en v27: tras cambiarla por enlace se puede entrar', async () => {
  db.tables.plid_v27_legacy_credentials = []
  const token = 'enlace-de-prueba'
  db.tables.plid_v27_password_reset_links = [{ id: 1, user_id: 1, token_hash: hashToken(token), expires_at: '2999-01-01T00:00:00Z', used_at: null }]
  const changed = await call('/public/password-reset', { method: 'POST', body: { token, password: 'Nueva1234' } })
  assert.equal(changed.status, 200, JSON.stringify(changed.body))
  const entered = await call('/public/password-authenticate', { method: 'POST', body: { dip: DIP, password: 'Nueva1234', clientId: 'plid27_test', redirectUri: CALLBACK, serviceKey: 'general' } })
  assert.equal(entered.status, 200)
})

test('menor tutelado: en un aparato nuevo confirma la persona tutora; después el aparato es de confianza', async () => {
  const { totpNow } = await import('./test/totp.js')
  const secret = 'JBSWY3DPEHPK3PXP'
  const kid = '87654321X'
  db.tables.solicitantes.push({ id: 2, dip: kid, nombre_real: 'Pau Ríos', fecha_nacimiento: '2018-05-01', rol: 'visitante', estado: 'activo', lista_negra: 0 })
  db.tables.plid_v27_legacy_credentials.push({ user_id: 2, password_hash: await bcrypt.hash(PASSWORD, 4) })
  db.tables.plid_v27_legal_acceptances.push(...['terms', 'privacy'].map((document_type) => ({ user_id: 2, document_type, version: 'v27-2026-10' })))
  db.tables.plid_v27_parental_requests = [{ tutor_user_id: 1, minor_user_id: 2, name: 'Pau', status: 'approved' }]
  db.tables.plid_v27_authenticators = [{ user_id: 1, enabled: true, secret_encrypted: encryptSecret(secret) }]
  db.tables.plid_v27_integrations[0].allowed_roles = ['miembro', 'visitante']
  db.tables.plid_v27_services[0].allowed_roles = ['miembro', 'visitante']
  const enter = (extra = {}) => call('/public/password-authenticate', { method: 'POST', body: { dip: kid, password: PASSWORD, clientId: 'plid27_test', redirectUri: CALLBACK, serviceKey: 'general', ...extra } })

  const first = (await enter()).body
  assert.equal(first.stage, 'tutor_confirm')
  assert.equal(first.redirectUrl, undefined)
  const headers = { 'X-PLID-Poll-Token': first.pollToken }
  assert.equal((await call(`/public/auth-requests/${first.requestId}`, { headers })).body.stage, 'waiting')
  // La contraseña sola no la cierra, ni los pasos posteriores
  assert.equal((await enter({ requestId: first.requestId })).status, 403)
  assert.equal((await call('/public/accept-legal', { method: 'POST', headers, body: { requestId: first.requestId, terms: true, privacy: true } })).status >= 400, true)

  const code = totpNow(secret)
  const wrong = code === '000000' ? '000001' : '000000'
  assert.equal((await call('/public/tutor-code', { method: 'POST', headers, body: { requestId: first.requestId, code: wrong } })).status, 401)
  assert.equal((await call('/public/tutor-code', { method: 'POST', headers, body: { requestId: first.requestId, code } })).body.stage, 'approved')
  const done = (await call(`/public/auth-requests/${first.requestId}`, { headers })).body
  assert.equal(done.stage, 'complete')
  assert.ok(done.trustToken)
  assert.equal((await enter({ trustToken: done.trustToken })).body.stage, 'complete')
  assert.equal((await enter({ trustToken: `${done.trustToken}x` })).body.stage, 'tutor_confirm')

  db.tables.plid_v27_legacy_credentials[1].password_hash = await bcrypt.hash(PASSWORD, 5)
  assert.equal((await enter({ trustToken: done.trustToken })).body.stage, 'tutor_confirm', 'al cambiar la contraseña deja de ser de confianza')
})

test('menor tutelado: la persona tutora lo aprueba desde su móvil vinculado', async () => {
  const kid = '87654321X'
  db.tables.solicitantes.push({ id: 2, dip: kid, nombre_real: 'Pau Ríos', fecha_nacimiento: '2018-05-01', rol: 'visitante', estado: 'activo', lista_negra: 0 })
  db.tables.plid_v27_legacy_credentials.push({ user_id: 2, password_hash: await bcrypt.hash(PASSWORD, 4) })
  db.tables.plid_v27_parental_requests = [{ tutor_user_id: 1, minor_user_id: 2, name: 'Pau', status: 'approved' }]
  db.tables.plid_v27_integrations[0].allowed_roles = ['miembro', 'visitante']
  db.tables.plid_v27_services[0].allowed_roles = ['miembro', 'visitante']
  const linked = await call('/app/link', { method: 'POST', headers: { 'X-App-Version': '999999' }, body: { dip: DIP, password: PASSWORD, acceptTerms: true, legalVersion: 'v27-2026-10' } })
  const headers = { 'X-Device-Token': linked.body.deviceToken, 'X-App-Version': '999999' }
  const waiting = (await call('/public/password-authenticate', { method: 'POST', body: { dip: kid, password: PASSWORD, clientId: 'plid27_test', redirectUri: CALLBACK, serviceKey: 'general' } })).body
  assert.equal(waiting.stage, 'tutor_confirm')
  const list = await call('/app/requests', { headers })
  assert.equal(list.status, 200, JSON.stringify([linked.body, list.body]))
  assert.equal(list.body.requests[0]._id, waiting.requestId)
  assert.equal(list.body.requests[0].codigo, waiting.confirmationCode)
  const decided = await call('/mobil/authorize', { method: 'POST', headers, body: { dip: DIP, requestId: waiting.requestId, authorized: true } })
  assert.equal(decided.status, 200)
  assert.equal(db.tables.plid_v27_auth_requests[0].status, 'authorized')
})

test('Placeta Junior abre la sesión del menor desde su pantalla, con la confirmación del adulto', async () => {
  const { publicEncrypt, generateKeyPairSync, constants } = await import('node:crypto')
  const { totpNow } = await import('./test/totp.js')
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
  Object.assign(process.env, { PLACETAID_V27_DOCUMENT_PRIVATE_KEY: pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PLACETAID_V27_DOCUMENT_PEPPER: 'p'.repeat(40), PLACETAID_V27_PARENTAL_APPS: 'plid27_test' })
  const encrypted = (text) => publicEncrypt({ key: pair.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(text)).toString('base64')
  const secret = 'JBSWY3DPEHPK3PXP'
  db.tables.solicitantes.push({ id: 2, dip: '87654321X', nombre_real: 'Pau Ríos', fecha_nacimiento: '2018-05-01', rol: 'visitante', estado: 'activo', lista_negra: 0 })
  db.tables.plid_v27_legacy_credentials.push({ user_id: 2, password_hash: await bcrypt.hash(PASSWORD, 4) })
  db.tables.plid_v27_parental_requests = [{ tutor_user_id: 1, minor_user_id: 2, name: 'Pau', status: 'approved' }]
  db.tables.plid_v27_authenticators = [{ user_id: 1, enabled: true, secret_encrypted: encryptSecret(secret) }]
  const client = { client_id: 'plid27_test', client_secret: 'secreto' }
  const post = (path, body) => call(`/public/junior/${path}`, { method: 'POST', body: { ...client, ...body } })
  const enter = (extra = {}) => post('login', { dip: '87654321X', encrypted_password: encrypted(PASSWORD), ...extra })

  assert.equal((await enter({ client_secret: 'otro' })).status, 401)
  assert.equal((await enter({ encrypted_password: encrypted('Mala12345') })).status, 401)
  assert.equal((await post('login', { dip: DIP, encrypted_password: encrypted(PASSWORD) })).status, 403, 'un adulto no entra por aquí')
  const first = (await enter()).body
  assert.equal(first.stage, 'tutor_confirm')
  const ticket = { requestId: first.requestId, pollToken: first.pollToken }
  assert.equal((await post('status', ticket)).body.stage, 'waiting')
  assert.equal((await post('tutor-code', { ...ticket, code: totpNow(secret) })).body.stage, 'approved')
  const done = (await post('status', ticket)).body
  assert.deepEqual([done.stage, done.dip, done.name], ['complete', '87654321X', 'Pau'])
  assert.equal((await post('status', ticket)).status, 410, 'un solo uso')
  assert.equal((await enter({ trustToken: done.trustToken })).body.stage, 'complete')
  process.env.PLACETAID_V27_PARENTAL_APPS = ''
  assert.equal((await enter()).status, 403)
})

const saveBirthDate = (step, birthDate, token = step.pollToken) => call('/public/birth-date', { method: 'POST', headers: { 'X-PLID-Poll-Token': token }, body: { requestId: step.requestId, birthDate } })

test('fecha de nacimiento obligatoria: se entrega en el canje', async () => {
  setScopes({ dip: 'required', birthDate: 'required' })
  const result = await login()
  assert.equal(result.body.stage, 'complete')
  assert.equal((await exchange(result.body.redirectUrl)).body.claims.birth_date, '1990-01-01')
})

test('sin autorización, el canje no lleva la fecha de nacimiento', async () => {
  assert.equal('birth_date' in (await exchange((await login()).body.redirectUrl)).body.claims, false)
})

test('sin fecha guardada se pide antes de seguir, y solo una vez', async () => {
  setScopes({ dip: 'required', birthDate: 'required' })
  Object.assign(db.tables.solicitantes[0], { fecha_nacimiento: null, edad: 0 }) // 0 es el valor por defecto de la columna
  const step = (await login()).body
  assert.equal(step.stage, 'birth_date_required')
  assert.equal((await saveBirthDate(step, '1990-01-01', 'otro')).status, 401)
  for (const bad of ['', '1990-02-30', '2999-01-01', '01/01/1990']) assert.equal((await saveBirthDate(step, bad)).status, 400)
  const done = await saveBirthDate(step, '1990-01-01')
  assert.equal(done.body.stage, 'complete')
  const { claims } = (await exchange(done.body.redirectUrl)).body
  assert.deepEqual([claims.birth_date, claims.over_18], ['1990-01-01', true])
  assert.ok(db.tables.solicitantes[0].edad >= 36)
  assert.ok(db.tables.plid_v27_audit.some((row) => row.event_type === 'birth_date_registered' && !JSON.stringify(row).includes('1990')))
  assert.equal((await login()).body.stage, 'complete')
})

test('la fecha guardada no se puede cambiar desde la pasarela', async () => {
  setScopes({ dip: true })
  const step = (await login()).body
  assert.equal(step.stage, 'consent_required')
  assert.equal((await saveBirthDate(step, '1980-01-01')).body.error, 'BIRTH_DATE_ALREADY_SET')
  assert.equal(db.tables.solicitantes[0].fecha_nacimiento, '1990-01-01')
})

test('quien consta como menor no puede declararse adulto', async () => {
  setScopes({ dip: 'required', birthDate: 'required' })
  Object.assign(db.tables.solicitantes[0], { fecha_nacimiento: null, edad: 14 })
  const step = (await login()).body
  assert.equal((await saveBirthDate(step, '1990-01-01')).body.error, 'BIRTH_DATE_MISMATCH')
})

test('una aplicación con edad mínima pide la fecha a quien no la tiene y aplica el límite', async () => {
  db.tables.plid_v27_integrations[0].min_age = 16
  Object.assign(db.tables.solicitantes[0], { fecha_nacimiento: null, edad: 0 })
  const step = (await login()).body
  assert.equal(step.stage, 'birth_date_required')
  const result = await saveBirthDate(step, `${new Date().getUTCFullYear() - 10}-01-01`)
  assert.deepEqual([result.body.stage, result.body.reason], ['denied', 'ACCESS_POLICY'])
})
