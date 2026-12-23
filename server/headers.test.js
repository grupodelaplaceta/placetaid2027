import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { securityHeaders } from './headers.js'

test('Vercel envía las mismas cabeceras de seguridad que Express', () => {
  const { headers } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  assert.deepEqual(Object.fromEntries(headers[0].headers.map(({ key, value }) => [key, value])), securityHeaders)
  assert.match(securityHeaders['Content-Security-Policy'], /frame-ancestors 'none'/)
})
