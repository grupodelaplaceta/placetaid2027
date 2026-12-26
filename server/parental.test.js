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
const { familyOrder } = await import('./parental.js')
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

test('el alta es inmediata: PlacetaID asigna el DIP y el menor entra con la contraseña elegida', async () => {
  const created = await call('/public/parental/requests', request)
  assert.equal(created.status, 201, JSON.stringify(created.body))
  assert.deepEqual([created.body.status, created.body.account], ['approved', 'not_configured'])
  assert.match(created.body.dip, /^\d{8}V$/)
  assert.equal((await call('/public/parental/requests', request)).status, 409)
  const minor = db.tables.solicitantes.at(-1)
  assert.deepEqual([minor.nombre_real, minor.edad, minor.estado], ['Laia Puig Vidal', 8, 'activo'])
  assert.ok(await bcrypt.compare('Patito2026', db.tables.plid_v27_legacy_credentials[0].password_hash))
  const listed = await call('/public/parental/requests/list', { client_id: 'junior', client_secret: 'secreto', tutor_dip: '11111111A' })
  assert.deepEqual([listed.body.requests[0].status, listed.body.requests[0].dip], ['approved', created.body.dip])
  const { id } = db.tables.plid_v27_parental_requests[0]
  assert.equal((await fetch(`${base}/admin/parental/${id}/approve`, { method: 'POST' })).status, 404)
  assert.equal((await call(`/admin/parental/${id}/review`, {}, true)).status, 200)
})

test('abre la cuenta Junior en PlacetaONE; si falla, el alta se mantiene y se reintenta al revisar', async () => {
  const real = globalThis.fetch
  const calls = []
  let status = 500
  globalThis.fetch = (url, options) => String(url).startsWith('https://pz.test')
    ? (calls.push({ url: String(url), body: JSON.parse(options.body), key: options.headers['x-api-key'] }), Promise.resolve(new Response('{"resultado":[]}', { status })))
    : real(url, options)
  Object.assign(process.env, { PLACETAONE_URL: 'https://pz.test/', PLACETAONE_API_KEY: 'clave-pz' })
  try {
    const created = await call('/public/parental/requests', request)
    assert.deepEqual([created.status, created.body.account], [201, 'failed'])
    status = 201
    const { id } = db.tables.plid_v27_parental_requests[0]
    assert.equal((await call(`/admin/parental/${id}/review`, {}, true)).body.account, 'ready')
    assert.deepEqual(calls.at(-1), { url: 'https://pz.test/api/v1/bk/junior', key: 'clave-pz', body: { dip: created.body.dip, tutor_dip: '11111111A', nombre: 'Laia Puig Vidal', nacimiento: request.birth_date } })
  } finally {
    globalThis.fetch = real
    delete process.env.PLACETAONE_URL
    delete process.env.PLACETAONE_API_KEY
  }
})

test('las órdenes de la sección Familia se validan', () => {
  assert.equal(familyOrder({ accion: 'panel' }), null)
  assert.equal(familyOrder({ accion: 'compra', id: 'x', aprobar: true }), null)
  assert.deepEqual(familyOrder({ accion: 'compra', id: '123e4567-e89b-12d3-a456-426614174000', aprobar: false }), { accion: 'compra', id: '123e4567-e89b-12d3-a456-426614174000', aprobar: false })
  assert.equal(familyOrder({ accion: 'control', iban: 'PZ-0002-0001', bloqueada: true, limiteDia: -1 }), null)
  assert.deepEqual(familyOrder({ accion: 'modo', iban: 'PZ-0002-0001', aprobar: false, tutor_dip: 'X' }), { accion: 'modo', iban: 'PZ-0002-0001', aprobar: false })
})

test('Familia exige sesión del titular', async () => {
  assert.equal((await call('/public/family')).status, 401)
  assert.equal((await call('/public/family', { accion: 'cuota', iban: 'PZ-0002-0001' })).status, 401)
})
