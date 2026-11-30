import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startFakeSupabase } from './test/fake-supabase.js'
import { eligibleCategories } from './categories.js'

const db = await startFakeSupabase()
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k', PLID27_SESSION_SECRET: 's'.repeat(40), PLID27_ENCRYPTION_KEY: 'e'.repeat(40), PLACETAID_V27_ADMIN_KEY: 'admin-clave', PLACETAID_ADMIN_KEY: '' })
const { createApp } = await import('./app.js')
const { hashToken } = await import('./security.js')

let server, base, admin, address = 0
const person = (id, age, rol = 'miembro') => ({ id, dip: `0000000${id}A`, nombre_real: `Persona ${id}`, fecha_nacimiento: null, edad: age, rol, estado: 'activo', lista_negra: 0 })

before(async () => {
  Object.assign(db.tables, {
    solicitantes: [person(1, 24), person(2, 40, 'administrador'), person(3, 12)],
    plid_v27_sessions: [1, 2, 3].map((id) => ({ token_hash: hashToken(`s${id}`), user_id: id, expires_at: '2999-01-01T00:00:00Z', revoked_at: null })),
    plid_v27_devices: [{ id: 'd1', user_id: 1, session_token_hash: hashToken('token-de-miembro-000'), active: true, revoked_at: null, expires_at: '2999-01-01T00:00:00Z' }, { id: 'd2', user_id: 2, session_token_hash: hashToken('token-de-junta-00000'), active: true, revoked_at: null, expires_at: '2999-01-01T00:00:00Z' }],
    rsp_votaciones: [{ id: 'v1', titulo: 'Secreta', grupo: 'Publico_General', categoria: 'General', destinatarios: [{ dip: '00000001A' }] }, { id: 'j1', titulo: 'Junta', grupo: 'junta', categoria: 'Junta', destinatarios: [] }],
    rsp_registro_votos: ['v1', 'j1'].map((votacion_id) => ({ id: `r-${votacion_id}`, votacion_id, dip: '00000002A', nombre: 'Persona 2', voto: 'a_favor' })),
  })
  server = createApp({ trustProxy: 1 }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
  admin = { Authorization: `Bearer ${(await call('/admin/session', { method: 'POST', body: { key: 'admin-clave' } })).body.token}` }
})
after(() => { server.close(); db.close() })

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  address += 1
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.1.0.${address % 250}`, ...headers }, body: body && JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const as = (id) => ({ Cookie: `plid_v27=s${id}` })
const proposals = [{ text: 'Sala Mirador', proposer: 'Marta Soler', role: 'Vocal' }, { text: 'Sala Comuna', proposer: 'Joan Vidal' }]
async function openElection(category) {
  const created = await call('/admin/elections', { method: 'POST', headers: admin, body: { category, kind: 'candidaturas', title: 'Nombre de la sala', closesAt: new Date(Date.now() + 86_400_000).toISOString(), proposals } })
  assert.equal(created.status, 201)
  return (await call(`/admin/elections/${created.body.id}/open`, { method: 'POST', headers: admin, body: {} })).body
}
const vote = (election, user, choice = 'p1') => call(`/public/elections/${election.id}/vote`, { method: 'POST', headers: as(user), body: { choice } })

test('censo por categorías en los límites de edad', () => {
  const of = (age, rol = 'miembro') => eligibleCategories({ rol }, age)
  assert.deepEqual(of(15), ['generales', 'junior'])
  assert.deepEqual(of(16), ['generales', 'joven'])
  assert.deepEqual(of(18), ['generales', 'pleno', 'joven'])
  assert.deepEqual(of(31), ['generales', 'pleno', 'joven'])
  assert.deepEqual(of(32), ['generales', 'pleno'])
  assert.deepEqual(of(null), ['generales'])
  assert.ok(of(40, 'moderador').includes('junta'))
})

test('voto secreto: censo, voto único, resultados solo al cierre y sin nombres', async () => {
  const election = await openElection('joven')
  assert.equal(election.number.startsWith('JV-'), true)
  assert.equal(election.census, 1)
  assert.equal((await vote(election, 3)).status, 403)
  assert.equal((await vote(election, 1, 'inventada')).status, 400)
  const cast = await vote(election, 1)
  assert.equal(cast.status, 201)
  assert.equal((await vote(election, 1, 'p2')).body.error, 'ALREADY_VOTED')
  assert.equal(db.tables.plid_v27_election_ballots[0].voter_name, null)
  assert.equal(JSON.stringify(db.tables.plid_v27_election_ballots).includes(cast.body.receipt), false)
  const open = await call(`/public/elections/${election.id}`, { headers: as(1) })
  assert.equal(open.body.results, undefined)
  assert.equal((await call('/admin/elections', { headers: admin })).body.find((item) => item.id === election.id).results, undefined)
  await call(`/admin/elections/${election.id}/close`, { method: 'POST', headers: admin, body: {} })
  const closed = await call(`/public/elections/${election.id}`, { headers: as(1) })
  assert.equal(closed.body.results.totals[0].votes, 1)
  assert.equal(closed.body.results.nominal, undefined)
  assert.equal((await vote(election, 1)).status, 409)
})

test('Junta: voto nominal', async () => {
  const election = await openElection('junta')
  assert.equal((await vote(election, 1)).status, 403)
  await vote(election, 2, 'p2')
  await call(`/admin/elections/${election.id}/close`, { method: 'POST', headers: admin, body: {} })
  const result = await call(`/public/elections/${election.id}`, { headers: as(2) })
  assert.deepEqual(result.body.results.nominal, [{ name: 'Persona 2', role: 'administrador', choice: 'Sala Comuna' }])
})

test('verificación: detecta una papeleta alterada', async () => {
  const election = await openElection('generales')
  const path = `/public/elections/verify/${election.verificationCode}`
  assert.equal((await call(path)).body.authentic, true)
  db.tables.plid_v27_elections.find((row) => row.id === election.id).title = 'Otro título'
  assert.equal((await call(path)).body.authentic, false)
  assert.equal((await call('/public/elections/verify/000000000000')).status, 404)
})

test('API heredada: no revela votos secretos y la Junta ve los suyos', async () => {
  const detail = async (id, token) => (await call(`/mobil/votaciones/detalle/${id}`, { headers: token ? { 'X-Device-Token': token } : {} })).body
  for (const token of [null, 'token-de-junta-00000']) assert.deepEqual((await detail('v1', token)).votos, [])
  assert.deepEqual((await detail('v1')).destinatarios, [])
  const adminList = await call('/admin/votaciones', { headers: { 'x-api-key': 'admin-clave' } })
  assert.equal(adminList.body.find((item) => item.id === 'v1').destinatarios.length, 1)
  assert.deepEqual((await detail('j1')).votos, [])
  assert.deepEqual((await detail('j1', 'token-de-miembro-000')).votos, [])
  assert.equal((await detail('j1', 'token-de-junta-00000')).votos.length, 1)
  assert.equal((await call('/mobil/votaciones/verificar/v1/00000002A')).status, 401)
})
