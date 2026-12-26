// Código TOTP de ahora, como lo muestra el Autentificador.
import { createHmac } from 'node:crypto'

export function totpNow(secret) {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const digest = createHmac('sha1', key).update(message).digest()
  return String((digest.readUInt32BE(digest.at(-1) & 0x0f) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
