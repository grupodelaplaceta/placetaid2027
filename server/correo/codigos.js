// Código de 6 cifras para confirmar el correo en el alta: 10 minutos, un uso, 5 intentos, 3 por hora.
import { createHmac, randomInt } from 'node:crypto'
import { supabase } from '../supabase.js'
import { secureEquals } from '../security.js'
import { cola } from './index.js'
import { plantilla } from './plantillas.js'

export const altaConCorreo = () => process.env.PLACETAID_V27_REGISTRATION_EMAIL === 'true'
export const normalizarCorreo = (v) => String(v || '').trim().toLowerCase()
const huella = (v) => createHmac('sha256', process.env.PLID27_SESSION_SECRET).update(v).digest('hex')
const tabla = () => supabase.from('plid_v27_correo_codigos')
async function leer(email) {
  const { data, error } = await tabla().select('*').eq('email_hash', huella(email))
  if (error) throw error
  return data[0] || null
}

export async function pedirCodigo(email) {
  const antes = await leer(email)
  const ahora = Date.now()
  const misma = antes && ahora - Date.parse(antes.ventana_en) < 3600_000
  if (antes && ahora - Date.parse(antes.enviado_en) < 60_000) return 'EMAIL_CODE_TOO_SOON'
  if (misma && antes.envios >= 3) return 'EMAIL_CODE_LIMIT'
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const caduca = new Date(ahora + 600_000).toISOString()
  const { error } = await tabla().upsert({ email_hash: huella(email), codigo_hash: huella(`${email}:${codigo}`), caduca_en: caduca, enviado_en: new Date(ahora).toISOString(), ventana_en: misma ? antes.ventana_en : new Date(ahora).toISOString(), envios: misma ? antes.envios + 1 : 1, intentos: 0 }, { onConflict: 'email_hash' })
  if (error) throw error
  const { puesto } = await cola.poner({ para: email, prioridad: 0, codigoAlta: true, caducaEn: caduca, ...plantilla({ tipo: 'Código de alta', titulo: 'Confirma tu correo', parrafos: ['Escribe este código para terminar el alta. Caduca en 10 minutos.', 'Si no estás creando una cuenta, ignora este mensaje.'], codigo }) })
  return puesto ? null : 'EMAIL_UNAVAILABLE'
}

export async function comprobarCodigo(email, codigo) {
  const fila = await leer(email)
  if (!fila || Date.parse(fila.caduca_en) < Date.now() || fila.intentos >= 5) return false
  if (secureEquals(fila.codigo_hash, huella(`${email}:${String(codigo || '')}`))) return true
  const { error } = await tabla().update({ intentos: fila.intentos + 1 }).eq('email_hash', fila.email_hash)
  if (error) throw error
  return false
}

export const gastarCodigo = async (email) => { await tabla().delete().eq('email_hash', huella(email)) }
