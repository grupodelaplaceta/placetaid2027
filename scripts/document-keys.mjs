// Genera las dos variables del alta. Ejecútalo una sola vez: node scripts/document-keys.mjs
import { generateKeyPairSync, randomBytes } from 'node:crypto'

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
console.log(`PLACETAID_V27_DOCUMENT_PRIVATE_KEY=${privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')}`)
console.log(`PLACETAID_V27_DOCUMENT_PEPPER=${randomBytes(32).toString('hex')}`)
