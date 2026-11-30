import { Router } from 'express'
import { supabase } from './supabase.js'

const MAX_BYTES = 150 * 1024
const PREFIX = 'data:image/jpeg;base64,'

/** Solo JPEG real y pequeño: la web lo recorta y comprime antes de enviarlo. */
export function isValidPhoto(value) {
  if (typeof value !== 'string' || !value.startsWith(PREFIX)) return false
  const body = value.slice(PREFIX.length)
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return false
  const bytes = Buffer.from(body, 'base64')
  return bytes.length > 100 && bytes.length <= MAX_BYTES && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

/** Foto oficial del DIP: la pone Administración y solo la ven ella y el titular. No se envía a las aplicaciones. */
export function createPhotoRoutes({ requireAdmin, requireUserSession, handleDbError, fail }) {
  const router = Router()
  const route = (handler) => async (req, res) => { try { await handler(req, res) } catch (error) { handleDbError(res, error) } }
  const read = async (userId) => {
    const { data, error } = await supabase.from('plid_v27_photos').select('image').eq('user_id', userId).maybeSingle()
    if (error) throw error
    return data?.image || null
  }
  const userId = (req, res) => {
    if (/^\d{1,15}$/.test(req.params.id)) return Number(req.params.id)
    fail(res, 400, 'INVALID_USER', 'Identidad no válida.')
    return null
  }

  router.get('/public/photo', requireUserSession, route(async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ photo: await read(req.userId) })
  }))

  router.get('/admin/users/:id/photo', requireAdmin, route(async (req, res) => {
    const id = userId(req, res)
    if (id !== null) res.set('Cache-Control', 'no-store').json({ photo: await read(id) })
  }))

  router.put('/admin/users/:id/photo', requireAdmin, route(async (req, res) => {
    const id = userId(req, res)
    if (id === null) return
    if (!isValidPhoto(req.body?.photo)) return fail(res, 400, 'INVALID_PHOTO', 'La foto debe ser un JPEG de 150 KB como máximo.')
    const { data: user, error: userError } = await supabase.from('solicitantes').select('id').eq('id', id).maybeSingle()
    if (userError) throw userError
    if (!user) return fail(res, 404, 'IDENTITY_NOT_FOUND', 'No se encontró la identidad.')
    const { error } = await supabase.from('plid_v27_photos').upsert({ user_id: id, image: req.body.photo, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) throw error
    await supabase.from('plid_v27_audit').insert({ target_user_id: id, event_type: 'identity_photo_updated', details: {} })
    res.json({ ok: true })
  }))

  router.delete('/admin/users/:id/photo', requireAdmin, route(async (req, res) => {
    const id = userId(req, res)
    if (id === null) return
    const { error } = await supabase.from('plid_v27_photos').delete().eq('user_id', id)
    if (error) throw error
    await supabase.from('plid_v27_audit').insert({ target_user_id: id, event_type: 'identity_photo_removed', details: {} })
    res.json({ ok: true })
  }))

  return router
}
