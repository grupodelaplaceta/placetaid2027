// Menores con cuenta de Control Parental: en un aparato nuevo, la contraseña no basta. Confirma la persona tutora,
// aprobando en su PlacetaID o escribiendo el código de su Autentificador. Después el aparato queda de confianza.
// La solicitud pendiente es una fila «password» en estado «pending»: no hace falta cambiar la base.
import crypto from 'node:crypto'
import { supabase } from './supabase.js'
import { hashToken, secureEquals } from './security.js'
import { pushToUser } from './push.js'

const TRUST_SECONDS = 365 * 24 * 60 * 60

const key = () => crypto.createHmac('sha256', process.env.PLID27_SESSION_SECRET).update('plid-junior-trust-v1').digest()
const sign = (body) => crypto.createHmac('sha256', key()).update(body).digest('base64url')

export async function tutorsOf(minorId) {
  const { data, error } = await supabase.from('plid_v27_parental_requests').select('tutor_user_id').eq('minor_user_id', minorId).eq('status', 'approved')
  if (error) throw error
  return [...new Set(data.map((row) => row.tutor_user_id))]
}

// El aparato de confianza deja de valer si cambia la contraseña del menor.
async function credentialMark(userId) {
  const { data, error } = await supabase.from('plid_v27_legacy_credentials').select('password_hash').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return hashToken(data?.password_hash || '').slice(0, 16)
}

export async function createTrustToken(userId) {
  const body = Buffer.from(JSON.stringify({ sub: userId, mark: await credentialMark(userId), exp: Math.floor(Date.now() / 1000) + TRUST_SECONDS })).toString('base64url')
  return `${body}.${sign(body)}`
}

export async function isTrusted(userId, token) {
  const [body, signature] = String(token || '').split('.')
  if (!body || !signature || !secureEquals(sign(body), signature)) return false
  const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  return data.sub === userId && data.exp > Date.now() / 1000 && data.mark === await credentialMark(userId)
}

export const notifyTutors = (tutors, requestId) => Promise.all(tutors.map((id) => pushToUser(id, 'auth_request', requestId)))

export const isWaitingForTutor = (request) => request.method === 'password' && request.status === 'pending'

// Lo que ve la persona tutora: solicitudes vivas de sus menores.
export async function pendingForTutor(tutorId) {
  const { data: minors, error } = await supabase.from('plid_v27_parental_requests').select('name,minor_user_id').eq('tutor_user_id', tutorId).eq('status', 'approved')
  if (error) throw error
  const names = new Map(minors.filter((row) => row.minor_user_id).map((row) => [row.minor_user_id, row.name]))
  if (!names.size) return []
  const { data, error: requestError } = await supabase.from('plid_v27_auth_requests').select('id,request_code,user_id,created_at,expires_at')
    .in('user_id', [...names.keys()]).eq('method', 'password').eq('status', 'pending').gt('expires_at', new Date().toISOString())
  if (requestError) throw requestError
  return data.map((row) => ({ id: row.id, code: row.request_code, name: names.get(row.user_id), createdAt: row.created_at, expiresAt: row.expires_at }))
}

// Aprueba o rechaza. Devuelve false si la solicitud no es de un menor suyo o ya no está pendiente.
export async function decideByTutor(tutorId, requestId, approve, how) {
  const { data: request, error } = await supabase.from('plid_v27_auth_requests').select('id,user_id,app_id,method,status,expires_at').eq('id', requestId).maybeSingle()
  if (error) throw error
  if (!request || !isWaitingForTutor(request) || Date.parse(request.expires_at) <= Date.now()) return false
  if (!(await tutorsOf(request.user_id)).includes(tutorId)) return false
  const { data: updated, error: updateError } = await supabase.from('plid_v27_auth_requests')
    .update({ status: approve ? 'authorized' : 'denied', completed_at: new Date().toISOString() })
    .eq('id', request.id).eq('status', 'pending').select('id').maybeSingle()
  if (updateError) throw updateError
  if (!updated) return false
  const { error: auditError } = await supabase.from('plid_v27_audit').insert({
    actor_user_id: tutorId, target_user_id: request.user_id, app_id: request.app_id,
    event_type: approve ? 'junior_login_approved' : 'junior_login_denied', details: { how },
  })
  if (auditError) throw auditError
  return true
}
