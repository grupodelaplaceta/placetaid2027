import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { constants, generateKeyPairSync, publicEncrypt } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const encrypt = (text) => publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(text)).toString('base64')
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k', PLID27_SESSION_SECRET: 's'.repeat(40), PLID27_ENCRYPTION_KEY: 'e'.repeat(40), PLACETAID_V27_ADMIN_KEY: 'admin-clave', PLACETAID_ADMIN_KEY: '', PLACETAID_V27_PARENTAL_APPS: 'junior', RESEND_API_KEY: '', PLACETAID_V27_DOCUMENT_PRIVATE_KEY: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PLACETAID_V27_DOCUMENT_PEPPER: 'p'.repeat(64) })
const { createApp } = await import('./app.js')
const { hashToken, signSession } = await import('./security.js')
let server, base
before(async () => {
  server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })
beforeEach(() => {
  for (const key of Object.keys(db.tables)) delete db.tables[key]
  Object.assign(db.tables, {
    plid_v27_integrations: ['junior', 'otra'].map((id) => ({ id: `app-${id}`, client_id: id, client_secret_hash: hashToken('secreto'), status: 'authorized' })),
    solicitantes: [
      { id: 1, dip: '11111111A', nombre_real: 'Marta Tutora', email: null, edad: 40, estado: 'activo', lista_negra: 0 },
      { id: 2, dip: '22222222B', nombre_real: 'Pau Joven', email: null, edad: 17, estado: 'activo', lista_negra: 0 },
    ],
    plid_v27_oauth_codes: [1, 2].map((user_id) => ({ user_id, app_id: 'app-junior', consumed_at: new Date().toISOString() })),
  })
})

const year = new Date().getUTCFullYear()
const request = { client_id: 'junior', client_secret: 'secreto', tutor_dip: '11111111A', name: 'Laia', surname: 'Puig Vidal', birth_date: `${year - 8}-03-02`, terms_version: 'web-2026-10', privacy_version: 'web-2026-10', declares_guardianship: true, encrypted_password: encrypt('Patito2026') }
async function call(path, body, admin) {
  const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(admin ? { Authorization: `Bearer ${signSession({ aud: 'plid-v27-admin', sub: 'a' }, 60)}` } : {}) }, body: body && JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

test('solo una aplicación permitida, con un tutor adulto que acaba de entrar, puede pedir el alta', async () => {
  const path = '/public/parental/requests'
  for (const [patch, status] of [
    [{ client_secret: 'mal' }, 401], [{ client_id: 'otra' }, 403], [{ tutor_dip: '22222222B' }, 403], [{ tutor_dip: '99999999Z' }, 403],
    [{ birth_date: `${year - 20}-01-01` }, 400], [{ surname: '<b>' }, 400], [{ declares_guardianship: false }, 400],
    [{ encrypted_password: encrypt('corta1') }, 400], [{ encrypted_password: 'Patito2026' }, 400],
  ]) assert.equal((await call(path, { ...request, ...patch })).status, status, JSON.stringify(patch))
  db.tables.plid_v27_oauth_codes[0].consumed_at = new Date(Date.now() - 3_600_000).toISOString()
  assert.equal((await call(path, request)).body.error, 'TUTOR_LOGIN_REQUIRED')
  assert.equal(db.tables.plid_v27_parental_requests?.length || 0, 0)
})

test('Administración aprueba, PlacetaID asigna el DIP y el menor entra con la contraseña elegida', async () => {
  assert.equal((await call('/public/parental/requests', request)).status, 201)
  assert.equal((await call('/public/parental/requests', request)).status, 409)
  const { id } = db.tables.plid_v27_parental_requests[0]
  assert.equal((await call(`/admin/parental/${id}/approve`, {})).status, 401)
  const approved = await call(`/admin/parental/${id}/approve`, {}, true)
  assert.equal(approved.status, 201, JSON.stringify(approved.body))
  assert.match(approved.body.dip, /^\d{8}V$/)
  const minor = db.tables.solicitantes.at(-1)
  assert.deepEqual([minor.nombre_real, minor.edad, minor.estado], ['Laia Puig Vidal', 8, 'activo'])
  assert.equal((await call(`/admin/parental/${id}/approve`, {}, true)).status, 409)
  assert.equal(db.tables.plid_v27_parental_requests[0].password_hash, null)
  assert.ok(await bcrypt.compare('Patito2026', db.tables.plid_v27_legacy_credentials[0].password_hash))
  const login = await call('/public/password-authenticate', { dip: approved.body.dip, password: 'Patito2026', clientId: 'junior' })
  assert.notEqual(login.body.error, 'INVALID_CREDENTIALS')
  const mine = await call('/public/parental/requests/list', request)
  assert.equal(mine.body.requests[0].dip, approved.body.dip)
  assert.equal((await call(`/admin/parental/${id}/review`, {}, true)).status, 200)
})

test('al rechazar se borran los datos del menor', async () => {
  await call('/public/parental/requests', request)
  const row = db.tables.plid_v27_parental_requests[0]
  assert.equal((await call(`/admin/parental/${row.id}/reject`, {}, true)).status, 200)
  assert.deepEqual([row.status, row.name, row.birth_date], ['rejected', null, null])
  assert.equal(db.tables.solicitantes.length, 2)
})

test('al aprobar se abre la cuenta Junior en PlacetaONE y un fallo no deshace el alta', async () => {
  const real = globalThis.fetch
  const calls = []
  let status = 500
  globalThis.fetch = (url, options) => String(url).startsWith('https://pz.test')
    ? (calls.push({ url: String(url), body: JSON.parse(options.body), key: options.headers['x-api-key'] }), Promise.resolve(new Response('{}', { status })))
    : real(url, options)
  Object.assign(process.env, { PLACETAONE_URL: 'https://pz.test/', PLACETAONE_API_KEY: 'clave-pz' })
  try {
    await call('/public/parental/requests', request)
    const { id } = db.tables.plid_v27_parental_requests[0]
    const approved = await call(`/admin/parental/${id}/approve`, {}, true)
    assert.deepEqual([approved.status, approved.body.account], [201, 'failed'])
    status = 201
    assert.equal((await call(`/admin/parental/${id}/review`, {}, true)).body.account, 'ready')
    assert.deepEqual(calls.at(-1), { url: 'https://pz.test/api/v1/bk/junior', key: 'clave-pz', body: { dip: approved.body.dip, tutor_dip: '11111111A', nombre: 'Laia Puig Vidal', nacimiento: request.birth_date } })
  } finally {
    globalThis.fetch = real
    delete process.env.PLACETAONE_URL
    delete process.env.PLACETAONE_API_KEY
  }
})
