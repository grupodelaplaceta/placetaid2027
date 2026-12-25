// Avisos push por Firebase Cloud Messaging (API HTTP v1). Sin PLACETAID_V27_FCM_SERVICE_ACCOUNT no hace nada.
// El aviso solo lleva el tipo y un identificador: ni DIP, ni códigos, ni nombres. La app pide el resto ya autenticada.
import { createSign } from 'node:crypto'
import { supabase } from './supabase.js'
import { eligibleCategories } from './categories.js'

const TEXT = {
  auth_request: ['Solicitud de acceso', 'Abre PlacetaID para revisarla.'],
  documento: ['Documento para firmar', 'Tienes un documento pendiente.'],
  votacion: ['Votación abierta', 'Ya puedes votar en PlacetaID.'],
  dispositivo: ['Nuevo dispositivo vinculado', 'Si no has sido tú, revísalo en PlacetaID.'],
}

let cached = null

function account() {
  try {
    const data = JSON.parse(process.env.PLACETAID_V27_FCM_SERVICE_ACCOUNT || '')
    return data.client_email && data.private_key && data.project_id ? data : null
  } catch { return null }
}

async function accessToken(data) {
  const now = Math.floor(Date.now() / 1000)
  if (cached && cached.email === data.client_email && cached.exp > now + 60) return cached.token
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: data.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`
  const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(data.private_key, 'base64url')}`
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error('FCM_AUTH_FAILED')
  cached = { email: data.client_email, token: body.access_token, exp: now + Number(body.expires_in || 3600) }
  return cached.token
}

async function liveDevices(filter) {
  let query = supabase.from('plid_v27_devices').select('id,user_id').eq('active', true).is('revoked_at', null).gt('expires_at', new Date().toISOString())
  if (filter) query = filter(query)
  const { data, error } = await query
  if (error) throw error
  return data
}

async function deliver(data, devices, type, id) {
  if (!devices.length) return
  const { data: rows, error } = await supabase.from('plid_v27_push_tokens').select('device_id,token').in('device_id', devices.map((device) => device.id))
  if (error) throw error
  if (!rows.length) return
  const bearer = await accessToken(data)
  const [title, body] = TEXT[type]
  await Promise.all(rows.map(async (row) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${data.project_id}/messages:send`, {
      method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      // Solo "data": la app compone el aviso y decide qué enseñar en la pantalla bloqueada.
      body: JSON.stringify({ message: { token: row.token, data: { type, id: String(id || ''), title, body }, android: { priority: 'HIGH', ttl: type === 'auth_request' ? '300s' : '86400s' } } }),
    })
    if (response.status === 404) await supabase.from('plid_v27_push_tokens').delete().eq('device_id', row.device_id)
  }))
}

// Un aviso que falla nunca rompe la operación que lo origina.
async function safely(task) {
  const data = account()
  if (!data) return
  try { await task(data) } catch (error) { console.error('[PlacetaID push]', error?.code || error?.message) }
}

export const pushToUser = (userId, type, id, { except } = {}) => safely(async (data) => {
  const devices = await liveDevices((query) => query.eq('user_id', userId))
  await deliver(data, devices.filter((device) => device.id !== except), type, id)
})

export const pushToDip = (dip, type, id) => safely(async () => {
  if (!TEXT[type]) return
  const { data: user, error } = await supabase.from('solicitantes').select('id').eq('dip', dip).maybeSingle()
  if (error) throw error
  if (user) await pushToUser(user.id, type, id)
})

// Votación abierta: solo a quien está en el censo y puede votar desde la app (mayores de edad).
export const pushElection = (category, id, calculateAge) => safely(async (data) => {
  const devices = await liveDevices()
  const ids = [...new Set(devices.map((device) => device.user_id))]
  if (!ids.length) return
  const { data: users, error } = await supabase.from('solicitantes').select('id,fecha_nacimiento,edad,rol').in('id', ids)
  if (error) throw error
  const allowed = new Set(users.filter((user) => calculateAge(user) >= 18 && eligibleCategories(user, calculateAge(user)).includes(category)).map((user) => user.id))
  await deliver(data, devices.filter((device) => allowed.has(device.user_id)), 'votacion', id)
})
