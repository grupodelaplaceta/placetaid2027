/** Categorías de votación: única fuente de verdad sobre quién puede votar. */
export const JUNTA_ROLES = ['administrador', 'moderador']
const role = (user) => String(user.rol || '').toLowerCase()
const between = (age, min, max) => age !== null && age >= min && age <= max

export const CATEGORIES = {
  generales: { label: 'Generales', prefix: 'GE', rule: 'Todas las identidades activas', allows: () => true },
  pleno: { label: 'Usuario Pleno', prefix: 'UP', rule: '18 años o más', allows: (_user, age) => between(age, 18, Infinity) },
  joven: { label: 'Joven', prefix: 'JV', rule: 'De 16 a 31 años', allows: (_user, age) => between(age, 16, 31) },
  junior: { label: 'Junior', prefix: 'JR', rule: 'Menores de 16 años', allows: (_user, age) => between(age, 0, 15) },
  junta: { label: 'Junta', prefix: 'JU', rule: 'Administración y moderación', allows: (user) => JUNTA_ROLES.includes(role(user)) },
}

// Las cuentas de visitante (entre ellas las del alta pública, sin verificar) no votan.
export const eligibleCategories = (user, age) => role(user) === 'visitante' ? [] : Object.keys(CATEGORIES).filter((key) => CATEGORIES[key].allows(user, age))
