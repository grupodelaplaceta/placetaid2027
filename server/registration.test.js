import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k', PLID27_SESSION_SECRET: 's'.repeat(40), PLACETAID_V27_DEVICE_KEY: '' })
const { createApp } = await import('./app.js')
const { eligibleCategories } = await import('./categories.js')
let server, base, address = 0
before(async () => {
  server = createApp({ trustProxy: 1 }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })
beforeEach(() => { for (const key of Object.keys(db.tables)) delete db.tables[key] })

const valid = { name: 'Lucía', surname: 'Ríos Álvarez', birthDate: '1999-05-04', password: 'Abcdef12', acceptPrivacy: true }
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
  ]
  for (const [patch, status] of cases) assert.equal((await post('/public/register', { ...valid, ...patch })).status, status, JSON.stringify(patch))
  assert.equal((await post('/public/register', valid, 'https://mala.example')).status, 403)
  assert.equal(db.tables.solicitantes?.length || 0, 0)
})

test('las cuentas autorregistradas no votan', () => {
  assert.deepEqual(eligibleCategories({ rol: 'visitante' }, 25), [])
  assert.ok(eligibleCategories({ rol: 'miembro' }, 25).includes('generales'))
})
