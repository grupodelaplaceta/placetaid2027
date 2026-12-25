import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k', PLID27_SESSION_SECRET: 's'.repeat(40), PLID27_ENCRYPTION_KEY: 'e'.repeat(40), PLACETAID_V27_ADMIN_KEY: 'admin-clave', PLACETAID_ADMIN_KEY: '' })
const { createApp } = await import('./app.js')
const { hashToken } = await import('./security.js')

let server, base
const person = (id, edad) => ({ id, dip: `0000000${id}A`, nombre_real: `Persona ${id}`, fecha_nacimiento: null, edad, rol: 'miembro', estado: 'activo', lista_negra: 0 })

before(async () => {
  Object.assign(db.tables, {
    solicitantes: [person(1, 17), person(2, null), person(3, 18)],
    plid_v27_sessions: [1, 2, 3].map((id) => ({ token_hash: hashToken(`s${id}`), user_id: id, expires_at: '2999-01-01T00:00:00Z', revoked_at: null })),
  })
  server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })

test('un menor no accede a su sesión de titular ni a su DIP', async () => {
  for (const [id, expected] of [[1, 403], [2, 403], [3, 200]]) {
    for (const path of ['/public/session', '/public/photo']) {
      const response = await fetch(base + path, { headers: { Cookie: `plid_v27=s${id}` } })
      if (path === '/public/photo' || expected === 403) assert.equal(response.status, expected, `${id} ${path}`)
      else assert.notEqual(response.status, 403)
    }
  }
})

test('aceptar los textos la primera vez no pierde la aplicación de destino', async () => {
  const redirectUri = 'https://app.example/callback'
  db.tables.solicitantes.push({ ...person(4, 8), dip: '00000004A' })
  db.tables.plid_v27_legacy_credentials = [{ user_id: 4, password_hash: await bcrypt.hash('Junior2026', 4) }]
  db.tables.plid_v27_integrations = [{ id: 'app-1', client_id: 'cliente-1', name: 'App', status: 'authorized', redirect_uris: [redirectUri], allowed_roles: ['miembro'], scopes: { dip: 'required' }, min_age: 0 }]
  db.tables.plid_v27_services = [{ id: 'servicio-1', app_id: 'app-1', service_key: 'general', enabled: true, min_age: 0, allowed_roles: ['miembro'] }]
  const post = async (path, body, headers = {}) => (await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).json()
  const first = await post('/public/password-authenticate', { dip: '00000004A', password: 'Junior2026', clientId: 'cliente-1', redirectUri })
  assert.equal(first.stage, 'legal_required')
  const done = await post('/public/accept-legal', { requestId: first.requestId, accepted: true }, { 'x-plid-poll-token': first.pollToken })
  assert.equal(done.stage, 'complete', JSON.stringify(done))
  assert.ok(done.redirectUrl.startsWith(`${redirectUri}?code=`))
})
