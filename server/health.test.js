import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k' })
const { createApp } = await import('./app.js')
const { supabase } = await import('./supabase.js')

let server, base
before(async () => {
  server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })

test('sin las migraciones de votaciones y fotos el acceso sigue disponible', async (t) => {
  const from = supabase.from.bind(supabase)
  t.mock.method(supabase, 'from', (table) => /election|photos/.test(table)
    ? { select: () => ({ limit: async () => ({ error: { code: 'PGRST205' } }) }) }
    : from(table))
  const response = await fetch(`${base}/health`)
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.missingOptionalTables.length, 4)
})
