// Correos de PlacetaID. Todos pasan por la cola común (docs/CORREO.md).
import { cola } from './correo/index.js'
import { ORIGEN, plantilla } from './correo/plantillas.js'

export async function sendPasswordResetEmail({ to, url, userName, adminName }) {
  const { puesto, motivo } = await cola.poner({ para: to, prioridad: 0, ...plantilla({ tipo: 'Cambio de contraseña', titulo: `Nuevo acceso para ${userName}`, parrafos: [`${adminName} ha creado tu identidad. El enlace permite cambiar la contraseña una sola vez y caduca en 48 horas.`, 'Si no reconoces esta operación, contacta con Administración.'], enlace: { texto: 'Cambiar contraseña', url } }) })
  return { sent: puesto, reason: motivo }
}

export async function sendParentalApprovedEmail({ to, minorName }) {
  const { puesto, motivo } = await cola.poner({ para: to, prioridad: 1, ...plantilla({ tipo: 'Cuenta Junior', titulo: 'Cuenta Junior aprobada', parrafos: [`La cuenta Junior de ${minorName} está aprobada.`, 'Entra en PlacetaID para ver sus datos. Se accede con su DIP y la contraseña que elegiste.'], enlace: { texto: 'Abrir PlacetaID', url: ORIGEN() } }) })
  return { sent: puesto, reason: motivo }
}
