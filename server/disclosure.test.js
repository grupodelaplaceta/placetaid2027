import test from 'node:test'
import assert from 'node:assert/strict'
import { buildClaims, describeDisclosure, parseScopes, scopeMode } from './disclosure.js'

const user = { dip: '12345678Z', email: 'a@example.test', nombre_real: 'Lucía Ríos Valle' }
const claims = (scopes, granted = []) => buildClaims({ user, age: 17, scopes, granted: new Set(granted), identityVerified: true })

test('un DIP obligatorio se incluye sin consentimiento', () => {
  assert.equal(claims({ dip: 'required' }).dip, user.dip)
})

test('un DIP «si acepta» solo se incluye con consentimiento', () => {
  assert.equal('dip' in claims({ dip: true }), false)
  assert.equal(claims({ dip: true }, ['dip']).dip, user.dip)
})

test('«nunca» prevalece sobre un consentimiento antiguo', () => {
  assert.equal('dip' in claims({ dip: false }, ['dip']), false)
  assert.equal('dip' in claims(undefined, ['dip']), false)
})

test('solo el DIP admite el modo obligatorio', () => {
  assert.equal(scopeMode({ email: 'required' }, 'email'), 'never')
  assert.equal(parseScopes({ email: 'required' }), null)
  assert.equal(parseScopes({ dip: 'si' }), null)
  assert.equal(parseScopes({ otro: true }), null)
  assert.equal(parseScopes({ dip: 'required' }).dip, 'required')
})

test('la pasarela separa lo obligatorio de lo opcional', () => {
  const disclosure = describeDisclosure({ dip: 'required', email: true, phone: true })
  assert.deepEqual(disclosure.required, ['dip'])
  assert.deepEqual(disclosure.optional, ['email'])
  assert.deepEqual(disclosure.unavailable, ['phone'])
})
