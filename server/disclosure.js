/**
 * Política de datos protegidos de PlacetaID v27.
 *
 * Cada integración guarda en `scopes` (jsonb) un valor por dato:
 *   false      → «Nunca»: no se pide ni se envía.
 *   true       → «Si acepta»: solo se envía con consentimiento del titular.
 *   'required' → «Obligatorio»: se envía siempre, sin pedir consentimiento.
 *                Solo lo admiten los campos de `REQUIRABLE_FIELDS`.
 *
 * Es el único sitio donde se interpretan esos valores en el servidor.
 */
export const BASE_FIELDS = ['login_correct', 'over_16', 'over_18', 'name', 'surname']
export const SHAREABLE_FIELDS = ['dip', 'email', 'birthDate', 'identityVerified']
export const UNAVAILABLE_FIELDS = ['phone', 'photo']
export const PROTECTED_FIELDS = [...SHAREABLE_FIELDS, ...UNAVAILABLE_FIELDS]
export const REQUIRABLE_FIELDS = ['dip', 'birthDate']

/** Fecha de nacimiento guardada, en AAAA-MM-DD. null si falta o no es una fecha real. */
export function birthDateOf(user) {
  const value = String(user?.fecha_nacimiento || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null
}

/** @returns {'never' | 'consent' | 'required'} */
export function scopeMode(scopes, field) {
  const value = scopes?.[field]
  if (value === 'required' && REQUIRABLE_FIELDS.includes(field)) return 'required'
  // Cualquier valor inesperado se trata como «Nunca» (fallo cerrado).
  return value === true ? 'consent' : 'never'
}

export const consentFields = (scopes) => SHAREABLE_FIELDS.filter((field) => scopeMode(scopes, field) === 'consent')
export const requiredFields = (scopes) => SHAREABLE_FIELDS.filter((field) => scopeMode(scopes, field) === 'required')

/** Lo que la pasarela anuncia al titular antes de identificarse. */
export function describeDisclosure(scopes) {
  return {
    base: BASE_FIELDS,
    required: requiredFields(scopes),
    optional: consentFields(scopes),
    unavailable: UNAVAILABLE_FIELDS.filter((field) => scopeMode(scopes, field) !== 'never'),
  }
}

/** Valida y completa el objeto `scopes` recibido desde Administración. Devuelve null si no es válido. */
export function parseScopes(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  if (Object.keys(input).some((key) => !PROTECTED_FIELDS.includes(key))) return null
  const scopes = {}
  for (const field of PROTECTED_FIELDS) {
    const value = input[field] ?? false
    const valid = typeof value === 'boolean' || (value === 'required' && REQUIRABLE_FIELDS.includes(field))
    if (!valid) return null
    scopes[field] = value
  }
  return scopes
}

/**
 * Construye las claims que recibirá la aplicación.
 * @param {object} input
 * @param {object} [input.scopes]   Política de la integración (sin ella solo salen las claims básicas).
 * @param {Set<string>} input.granted Campos con consentimiento vigente.
 */
export function buildClaims({ user, age, scopes, granted, identityVerified }) {
  const nameParts = String(user.nombre_real || user.alias || '').trim().split(/\s+/).filter(Boolean)
  const allowed = (field) => {
    const mode = scopeMode(scopes, field)
    return mode === 'required' || (mode === 'consent' && granted.has(field))
  }
  return {
    login_correct: true,
    over_16: age !== null && age >= 16,
    over_18: age !== null && age >= 18,
    name: nameParts[0] || '',
    surname: nameParts.slice(1).join(' '),
    ...(allowed('dip') ? { dip: user.dip } : {}),
    ...(allowed('email') ? { email: user.email } : {}),
    ...(allowed('birthDate') && birthDateOf(user) ? { birth_date: birthDateOf(user) } : {}),
    ...(allowed('identityVerified') && identityVerified ? { identity_verified: true } : {}),
  }
}
