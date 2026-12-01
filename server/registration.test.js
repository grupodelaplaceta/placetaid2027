import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { constants, generateKeyPairSync, publicEncrypt } from 'node:crypto'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const encrypt = (text) => publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(text)).toString('base64')
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k', PLID27_SESSION_SECRET: 's'.repeat(40), PLACETAID_V27_DEVICE_KEY: '', PLACETAID_V27_DOCUMENT_PRIVATE_KEY: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PLACETAID_V27_DOCUMENT_PEPPER: 'p'.repeat(64) })
const { createApp } = await import('./app.js')
const { eligibleCategories } = await import('./categories.js')
const { normalizeDocument } = await import('./identity-document.js')
let server, base, address = 0
before(async () => {
  server = createApp({ trustProxy: 1 }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })
beforeEach(() => { for (const key of Object.keys(db.tables)) delete db.tables[key] })

const valid = { name: 'Lucía', surname: 'Ríos Álvarez', birthDate: '1999-05-04', password: 'Abcdef12', acceptPrivacy: true, encryptedDocument: encrypt('48151623' + 'TRWAGMYFPDXBNJZSQVHLCKE'[48151623 % 23]) }
async function post(path, body, origin = 'https://www.laplaceta.org') {
  address += 1
  const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'X-Forwarded-For': `10.1.0.${address}` }, body: JSON.stringify(body) })
  return { status: response.status, cors: response.headers.get('access-control-allow-origin'), body: await response.json() }
}

test('el alta crea una identidad activa que puede entrar con su DIP', async () => {
  const result = await post('/public/register', valid)
  assert.equal(result.status, 201)
  assert.match(result.body.dip, /^\d{8}A$/)
  assert.equal(result.cors, 'https://www.laplaceta.org')
  const [user] = db.tables.solicitantes
  assert.deepEqual([user.estado, user.rol, user.email], ['activo', 'visitante', null])
  assert.notEqual(db.tables.plid_v27_legacy_credentials[0].password_hash, valid.password)
  const login = await post('/public/password-authenticate', { dip: result.body.dip, password: valid.password })
  assert.equal(login.status, 200, JSON.stringify(login.body))
  assert.equal(login.body.stage, 'legal_required')
})

test('rechaza menores de 16, datos no válidos, bots y otras webs', async () => {
  const cases = [
    [{ birthDate: `${new Date().getUTCFullYear() - 10}-01-01` }, 403], [{ birthDate: '2000-02-30' }, 400],
    [{ password: 'corta1' }, 400], [{ name: '<b>x</b>' }, 400], [{ acceptPrivacy: false }, 400], [{ website: 'spam' }, 400],
    [{ encryptedDocument: undefined }, 400], [{ encryptedDocument: 'basura' }, 400], [{ encryptedDocument: encrypt('12345678A') }, 400],
  ]
  for (const [patch, status] of cases) assert.equal((await post('/public/register', { ...valid, ...patch })).status, status, JSON.stringify(patch))
  assert.equal((await post('/public/register', valid, 'https://mala.example')).status, 403)
  assert.equal(db.tables.solicitantes?.length || 0, 0)
})

test('las cuentas autorregistradas no votan', () => {
  assert.deepEqual(eligibleCategories({ rol: 'visitante' }, 25), [])
  assert.ok(eligibleCategories({ rol: 'miembro' }, 25).includes('generales'))
})

test('valida la letra de DNI y NIE', () => {
  assert.equal(normalizeDocument(' x-1234567 l '), 'X1234567L')
  for (const bad of ['X1234567A', '12345678Z', '00000000T', '1234567L', '', null]) assert.equal(normalizeDocument(bad), null, String(bad))
})

test('un documento solo da de alta una cuenta y no se guarda en claro', async () => {
  assert.equal((await post('/public/register', valid)).status, 201)
  const again = await post('/public/register', { ...valid, name: 'Otra' })
  assert.deepEqual([again.status, again.body.error], [409, 'DOCUMENT_ALREADY_REGISTERED'])
  assert.equal(db.tables.solicitantes.length, 1)
  assert.match(db.tables.plid_v27_identity_documents[0].document_hash, /^[0-9a-f]{64}$/)
  assert.ok(!JSON.stringify(db.tables).includes('48151623'))
})

test('publica la clave y cierra el alta si falta la configuración', async () => {
  const key = await fetch(`${base}/public/register/key`, { headers: { Origin: 'https://www.laplaceta.org' } })
  assert.equal(key.headers.get('access-control-allow-origin'), 'https://www.laplaceta.org')
  assert.equal((await key.json()).publicKey, publicKey.export({ format: 'der', type: 'spki' }).toString('base64'))
  const pepper = process.env.PLACETAID_V27_DOCUMENT_PEPPER
  process.env.PLACETAID_V27_DOCUMENT_PEPPER = ''
  assert.equal((await post('/public/register', valid)).status, 503)
  process.env.PLACETAID_V27_DOCUMENT_PEPPER = pepper
})
