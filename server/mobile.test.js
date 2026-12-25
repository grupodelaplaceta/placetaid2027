import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k', PLID27_SESSION_SECRET: 's'.repeat(40), PLID27_ENCRYPTION_KEY: 'e'.repeat(40), PLACETAID_V27_ADMIN_KEY: 'admin-clave', PLACETAID_ADMIN_KEY: '', PLACETAID_V27_FCM_SERVICE_ACCOUNT: '', PLACETAID_V27_SILP_URL: '', PLACETAID_V27_APP_MINIMUM: '0' })
const { createApp } = await import('./app.js')
const { hashToken } = await import('./security.js')

let server, base, address = 0
const person = (id, edad) => ({ id, dip: `0000000${id}A`, nombre_real: `Persona ${id}`, fecha_nacimiento: null, edad, rol: 'miembro', estado: 'activo', lista_negra: 0 })
const PASSWORD = 'Patito2026'

before(async () => {
  const password_hash = await bcrypt.hash(PASSWORD, 4)
  Object.assign(db.tables, {
    solicitantes: [person(1, 30), person(2, 17), person(3, 12), person(4, 30), person(5, 40)],
    plid_v27_legacy_credentials: [1, 2, 3, 4, 5].map((user_id) => ({ user_id, password_hash })),
    plid_v27_devices: [{ id: 'viejo', user_id: 1, device_id: 'elegido-por-el-cliente', session_token_hash: hashToken('t'.repeat(40)), active: true, revoked_at: null, expires_at: '2999-01-01T00:00:00Z' }],
    rsp_documentos: [{ id: 'doc1', titulo: 'Acta', tipo: 'documento', contenido: 'Texto del acta', estado: 'pendiente', destinatarios: [{ dip: '00000001A', firmado: false, rechazado: false }, { dip: '00000005A', nombre: 'Otra persona', firmaBase64: 'secreto' }] }],
  })
  server = createApp({ trustProxy: 1 }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })

async function call(path, { method = 'GET', body, token } = {}) {
  address += 1
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.2.0.${address % 250}`, ...(token ? { 'X-Device-Token': token } : {}) }, body: body && JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const link = (id, extra = {}) => call('/app/link', { method: 'POST', body: { dip: `0000000${id}A`, password: PASSWORD, deviceName: 'Móvil', acceptTerms: true, legalVersion: 'v27-2026-10', ...extra } })
function totp(secret) {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)))
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const digest = createHmac('sha1', key).update(message).digest()
  return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

test('vincular: contraseña, edad y bloqueo por intentos', async () => {
  assert.equal((await link(1, { password: 'mala12345' })).status, 401)
  assert.equal((await link(3)).body.error, 'MINOR_GATEWAY_ONLY')
  assert.equal((await link(1, { acceptTerms: false })).status, 400)
  assert.equal((await link(1, { legalVersion: 'antigua' })).status, 400)
  for (let i = 0; i < 5; i += 1) await link(4, { password: 'mala12345' })
  assert.equal((await link(4)).status, 429)
})

test('el token antiguo elegido por el cliente no abre la API de la app', async () => {
  assert.equal((await call('/app/me', { token: 't'.repeat(40) })).status, 401)
  assert.equal((await call('/app/me')).status, 401)
})

test('16 y 17 años: accesos y códigos, sin firmas, votaciones ni familia', async () => {
  const { body } = await link(2)
  const token = body.deviceToken
  assert.deepEqual((await call('/app/me', { token })).body.features, ['accesos', 'codigos'])
  for (const path of ['/app/documents', '/app/public/elections', '/app/public/family']) assert.equal((await call(path, { token })).status, 403, path)
})

test('firmas: solo lo propio, con la huella de lo leído', async () => {
  const token = (await link(1)).body.deviceToken
  const { body } = await call('/app/documents', { token })
  assert.equal(body.documents.length, 1)
  assert.equal(JSON.stringify(body).includes('secreto'), false)
  assert.equal((await call('/app/documents/doc1/sign', { method: 'POST', token, body: { hash: 'otra' } })).status, 409)
  assert.equal((await call('/app/documents/doc1/sign', { method: 'POST', token, body: { hash: body.documents[0].hash } })).status, 200)
  assert.equal(db.tables.rsp_documentos[0].destinatarios[0].firmado, true)
  assert.equal((await call('/app/public/elections', { token })).status, 200)
})

test('código del Autentificador: alta en la app, segundo factor al vincular y desvinculación', async () => {
  const token = (await link(5)).body.deviceToken
  assert.equal((await call('/app/authenticator', { method: 'POST', token, body: { password: 'mala12345' } })).status, 401)
  const { body } = await call('/app/authenticator', { method: 'POST', token, body: { password: PASSWORD } })
  assert.match(body.secret, /^[A-Z2-7]{32}$/)
  assert.equal((await call('/app/authenticator', { method: 'POST', token, body: { password: PASSWORD } })).status, 409)
  assert.equal((await link(5)).body.error, 'TOTP_REQUIRED')
  assert.equal((await link(5, { totp: totp(body.secret) })).status, 201)
  assert.equal((await call('/app/devices/current', { method: 'DELETE', token })).status, 200)
  assert.equal((await call('/app/me', { token })).status, 401)
})

test('avisos push: solo tipo e identificador, sin datos personales', async () => {
  const { privateKey } = (await import('node:crypto')).generateKeyPairSync('rsa', { modulusLength: 2048 })
  const { pushToUser } = await import('./push.js')
  db.tables.plid_v27_push_tokens = [{ device_id: 'viejo', token: 'aviso-de-prueba' }]
  process.env.PLACETAID_V27_FCM_SERVICE_ACCOUNT = JSON.stringify({ client_email: 'a@b', project_id: 'p', private_key: privateKey.export({ format: 'pem', type: 'pkcs8' }) })
  const real = globalThis.fetch
  const sent = []
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('oauth2.googleapis.com')) return new Response(JSON.stringify({ access_token: 'x', expires_in: 3600 }))
    if (String(url).includes('fcm.googleapis.com')) { sent.push(JSON.parse(init.body).message); return new Response('{}') }
    return real(url, init)
  }
  try { await pushToUser(1, 'auth_request', 'r1') } finally { globalThis.fetch = real; process.env.PLACETAID_V27_FCM_SERVICE_ACCOUNT = '' }
  assert.equal(sent.length, 1)
  assert.deepEqual(Object.keys(sent[0].data).sort(), ['body', 'id', 'title', 'type'])
  assert.equal(JSON.stringify(sent[0]).includes('00000001A'), false)
})

test('una versión bloqueada en SILP no pasa; sin SILP no se bloquea a nadie', async () => {
  const real = globalThis.fetch
  let down = false
  globalThis.fetch = (url, options) => {
    if (!String(url).startsWith('https://silp.test/')) return real(url, options)
    if (down) return Promise.reject(new Error('caído'))
    return Promise.resolve(Response.json({ version_minima: 5, version_ultima: 9, url: 'http://inseguro', mensaje: 'Actualiza' }))
  }
  process.env.PLACETAID_V27_SILP_URL = 'https://silp.test'
  try {
    const info = await call('/app/version')
    assert.deepEqual(info.body, { version_minima: 5, version_ultima: 9, url: '', mensaje: 'Actualiza' })
    assert.equal((await call('/app/me')).status, 426)
    const headers = { 'X-App-Version': '5' }
    assert.equal((await real(`${base}/app/me`, { headers })).status, 401)
    down = true
    process.env.PLACETAID_V27_SILP_URL = 'https://silp.test/otro'
    assert.equal((await call('/app/me')).status, 401)
  } finally {
    globalThis.fetch = real
    process.env.PLACETAID_V27_SILP_URL = ''
  }
})

test('las compilaciones anteriores a la roseta correcta tienen que actualizarse', async () => {
  delete process.env.PLACETAID_V27_APP_MINIMUM
  try {
    const info = await call('/app/version')
    assert.equal(info.body.version_minima, 270011)
    assert.match(info.body.url, /^https:/)
    assert.equal((await call('/app/me')).status, 426)
    assert.equal((await fetch(`${base}/app/me`, { headers: { 'X-App-Version': '270010' } })).status, 426)
    assert.equal((await fetch(`${base}/app/me`, { headers: { 'X-App-Version': '270011' } })).status, 401)
  } finally {
    process.env.PLACETAID_V27_APP_MINIMUM = '0'
  }
})
