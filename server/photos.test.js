import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidPhoto } from './photos.js'

const jpeg = (size) => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(size)]).toString('base64')

test('la foto del DIP solo admite JPEG pequeños', () => {
  assert.equal(isValidPhoto(jpeg(500)), true)
  assert.equal(isValidPhoto(jpeg(200 * 1024)), false)
  assert.equal(isValidPhoto('data:image/svg+xml;base64,PHN2Zz4='), false)
  assert.equal(isValidPhoto('data:image/jpeg;base64,' + Buffer.alloc(500).toString('base64')), false)
  assert.equal(isValidPhoto('https://example.test/a.jpg'), false)
})
