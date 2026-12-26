// Correos de PlacetaID. Todos pasan por la cola común (docs/CORREO.md).
import { cola } from './correo/index.js'
import { ORIGEN, plantilla } from './correo/plantillas.js'

// Mientras no esté configurado Google, sigue saliendo por Resend (si lo estaba).
async function mandar(correo) {
  const { puesto, motivo } = await cola.poner(correo)
  if (puesto) return { sent: true }
  const { RESEND_API_KEY: clave, RESEND_FROM_EMAIL: desde } = process.env
  if (!clave || !desde || !correo.para) return { sent: false, reason: motivo }
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: desde, to: [correo.para], subject: correo.asunto, text: correo.texto, html: correo.html }) })
  return r.ok ? { sent: true } : { sent: false, reason: 'RESEND_REQUEST_FAILED' }
}

export async function sendPasswordResetEmail({ to, url, userName, adminName }) {
  return mandar({ para: to, prioridad: 0, ...plantilla({ tipo: 'Cambio de contraseña', titulo: `Nuevo acceso para ${userName}`, parrafos: [`${adminName} ha creado tu identidad. El enlace permite cambiar la contraseña una sola vez y caduca en 48 horas.`, 'Si no reconoces esta operación, contacta con Administración.'], enlace: { texto: 'Cambiar contraseña', url } }) })
}

export async function sendParentalApprovedEmail({ to, minorName }) {
  return mandar({ para: to, prioridad: 1, ...plantilla({ tipo: 'Cuenta Junior', titulo: 'Cuenta Junior aprobada', parrafos: [`La cuenta Junior de ${minorName} está aprobada.`, 'Entra en PlacetaID para ver sus datos. Se accede con su DIP y la contraseña que elegiste.'], enlace: { texto: 'Abrir PlacetaID', url: ORIGEN() } }) })
}
