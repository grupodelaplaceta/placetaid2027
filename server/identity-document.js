// DNI/NIE del alta: llega cifrado desde el navegador y solo se guarda un HMAC para impedir duplicados.
import { constants, createHmac, createPrivateKey, createPublicKey, privateDecrypt } from 'node:crypto'

const LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE'
// Números de muestra que superan la letra de control pero no identifican a nadie.
const SAMPLES = new Set(['00000000T', '00000001R', '12345678Z', '99999999R'])

// Comprueba formato y letra de control. No demuestra que el documento exista ni que sea de quien lo escribe.
export function normalizeDocument(value) {
  const document = String(value || '').toUpperCase().replace(/[\s.-]/g, '')
  if (!/^(\d{8}|[XYZ]\d{7})[A-Z]$/.test(document) || SAMPLES.has(document)) return null
  const number = Number(document.slice(0, -1).replace(/^[XYZ]/, (letter) => 'XYZ'.indexOf(letter)))
  return LETTERS[number % 23] === document.at(-1) ? document : null
}

// Sin clave privada o sin secreto no hay alta: devuelve null.
export function documentKeys() {
  const encoded = process.env.PLACETAID_V27_DOCUMENT_PRIVATE_KEY
  const pepper = process.env.PLACETAID_V27_DOCUMENT_PEPPER || ''
  if (!encoded || pepper.length < 32) return null
  try {
    const privateKey = createPrivateKey({ key: Buffer.from(encoded, 'base64'), format: 'der', type: 'pkcs8' })
    const publicKey = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).toString('base64')
    return { privateKey, publicKey, hash: (document) => createHmac('sha256', pepper).update(document).digest('hex') }
  } catch (error) {
    console.error('[PlacetaID API] Clave de documentos no válida:', error.message)
    return null
  }
}

// Texto cifrado con la clave pública del alta (DNI/NIE o la contraseña que fija un tutor).
export function decryptText(keys, encrypted) {
  if (typeof encrypted !== 'string' || !encrypted || encrypted.length > 700) return null
  try {
    return privateDecrypt({ key: keys.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(encrypted, 'base64')).toString('utf8')
  } catch {
    return null
  }
}

export function decryptDocument(keys, encrypted) {
  const text = decryptText(keys, encrypted)
  return text === null ? null : normalizeDocument(text)
}
