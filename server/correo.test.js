import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { constants, generateKeyPairSync, publicEncrypt } from 'node:crypto'
import { startFakeSupabase } from './test/fake-supabase.js'

const db = await startFakeSupabase()
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
Object.assign(process.env, { SUPABASE_URL: db.url, SUPABASE_SERVICE_KEY: 'k', PLID27_SESSION_SECRET: 's'.repeat(40), PLACETAID_V27_DEVICE_KEY: '', PLACETAID_V27_DOCUMENT_PRIVATE_KEY: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PLACETAID_V27_DOCUMENT_PEPPER: 'p'.repeat(64), PLACETAID_V27_REGISTRATION_EMAIL: 'true', CORREO_BUZON: 'id@laplaceta.org', CORREO_GOOGLE_CLIENT_ID: 'a', CORREO_GOOGLE_CLIENT_SECRET: 'b', CORREO_GOOGLE_REFRESH_TOKEN: 'c', CORREO_CRON_SECRET: 'reloj' })

const salidos = []
const real = globalThis.fetch
globalThis.fetch = async (url, options) => {
  if (String(url).includes('oauth2.googleapis.com')) return new Response(JSON.stringify({ access_token: 't' }))
  if (String(url).includes('gmail.googleapis.com')) { salidos.push(Buffer.from(JSON.parse(options.body).raw, 'base64url').toString()); return new Response('{}') }
  return real(url, options)
}
const { createApp } = await import('./app.js')
const { crearCola } = await import('./correo/cola.js')
const { supabase } = await import('./supabase.js')
const { cabe, cifrasDelDia, topeDe } = await import('./correo/limites.js')
let server, base, ip = 0
before(async () => {
  server = createApp({ trustProxy: 1 }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); db.close() })
beforeEach(() => { salidos.length = 0; for (const key of Object.keys(db.tables)) delete db.tables[key] })

const post = async (path, body, headers = {}) => {
  const response = await real(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.2.0.${++ip}`, ...headers }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}
const cuerpo = (mime) => Buffer.from(mime.split('Content-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0], 'base64').toString()

test('subida gradual, tramos y cifras del día', () => {
  const ahora = new Date('2027-02-01T12:00:00Z')
  assert.deepEqual([topeDe(null, ahora), topeDe('2027-01-22T12:00:00Z', ahora), topeDe('2027-01-01T00:00:00Z', ahora), topeDe('2027-01-01T00:00:00Z', ahora, 5000)], [200, 500, 1000, 1000])
  assert.deepEqual([cabe(3, 699, 1000), cabe(3, 700, 1000), cabe(2, 899, 1000), cabe(1, 900, 1000), cabe(0, 999, 1000), cabe(0, 1000, 1000)], [true, false, true, false, true, false])
  const c = cifrasDelDia('2027-01-10', [{ prioridad: 0, codigo_alta: true, enviado_en: '2027-01-10T10:00:00Z' }, { prioridad: 2, enviado_en: '2027-01-09T20:00:00Z' }], { tope: 1000, enCola: 0, fallidos: 0, bloqueos: 0 })
  assert.deepEqual([c.p0, c.p2, c.codigos_alta, c.pico_24h, c.fuera_de_tramo], [1, 0, 1, 2, 0])
})

test('el alta pide el código enviado al correo y lo gasta', async () => {
  const email = 'lucia@example.org'
  assert.equal((await post('/public/register/email-code', { email })).status, 202)
  assert.equal(salidos.length, 1)
  const codigo = cuerpo(salidos[0]).match(/\b\d{6}\b/)[0]
  assert.equal(db.tables.correo_cola[0].destinatario, null)
  assert.equal((await post('/public/register/email-code', { email })).status, 429)
  const encryptedDocument = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from('48151623' + 'TRWAGMYFPDXBNJZSQVHLCKE'[48151623 % 23])).toString('base64')
  const alta = { name: 'Lucía', surname: 'Ríos', birthDate: '1999-05-04', password: 'Abcdef12', acceptPrivacy: true, encryptedDocument, email }
  assert.equal((await post('/public/register', { ...alta, emailCode: codigo === '000000' ? '000001' : '000000' })).status, 400)
  const bien = await post('/public/register', { ...alta, emailCode: codigo })
  assert.equal(bien.status, 201, JSON.stringify(bien.body))
  assert.equal(db.tables.solicitantes[0].email, email)
  assert.equal(db.tables.plid_v27_correo_codigos.length, 0)
})

test('la cola respeta el tramo, ordena por prioridad y para si Google agota el cupo', async () => {
  const orden = []
  let respuesta = { ok: true }
  const cola = crearCola(supabase, { pausa: 0, enviar: async (_, c) => { orden.push(c.asunto); return respuesta } })
  for (const [asunto, prioridad] of [['boletin', 3], ['nota', 2], ['doc', 1]]) await cola.poner({ para: 'a@example.org', prioridad, asunto, texto: 't', html: 'h' })
  await cola.procesar()
  assert.deepEqual(orden, ['doc', 'nota', 'boletin'])
  db.tables.correo_cola.push(...Array.from({ length: 137 }, (_, i) => ({ id: `x${i}`, prioridad: 2, estado: 'enviado', enviado_en: new Date().toISOString() })))
  await cola.poner({ para: 'a@example.org', prioridad: 3, asunto: 'tarde', texto: 't', html: 'h' })
  assert.deepEqual(await cola.procesar(), { enviados: 0, aplazados: 1 }) // 140 = 70 % de 200
  respuesta = { ok: false, motivo: 'cupo', detalle: 'Gmail 429' }
  await cola.poner({ para: 'a@example.org', prioridad: 0, asunto: 'codigo', texto: 't', html: 'h' })
  assert.ok(Date.parse(db.tables.correo_estado[0].bloqueado_hasta) > Date.now())
  assert.equal(db.tables.correo_bloqueos.length, 1)
})

test('el comprobante de identidad entrega la fecha de nacimiento oficial', async () => {
  const { createIdentityProof } = await import('./security.js')
  db.tables.plid_v27_integrations = [{ id: 'app', status: 'authorized' }]
  db.tables.solicitantes = [{ id: 'u1', dip: '48151623A', estado: 'activo', lista_negra: 0, fecha_nacimiento: '1999-05-04' }]
  const { proof } = createIdentityProof({ userId: 'u1', appId: 'app' })
  assert.deepEqual((await post('/public/identity-proof/verify', { proof })).body, { ok: true, dip: '48151623A', birthDate: '1999-05-04' })
  db.tables.solicitantes[0].fecha_nacimiento = null
  assert.equal('birthDate' in (await post('/public/identity-proof/verify', { proof })).body, false)
})

test('el proceso programado exige su secreto', async () => {
  assert.equal((await post('/correo/procesar', {})).status, 401)
  assert.equal((await post('/correo/procesar', {}, { Authorization: 'Bearer reloj' })).status, 200)
})
