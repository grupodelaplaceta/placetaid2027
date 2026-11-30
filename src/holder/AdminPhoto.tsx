import { useEffect, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { request } from '../votes/types'

/** Recorta al formato carnet (4:5) y comprime en el navegador. */
async function toCardPhoto(file: File) {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 450
  const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, (canvas.width - bitmap.width * scale) / 2, (canvas.height - bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale)
  return canvas.toDataURL('image/jpeg', 0.85)
}

export function AdminPhoto({ userId, token }: { userId: string; token: string }) {
  const [photo, setPhoto] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const enabled = Boolean(token) && /^\d+$/.test(userId)
  const path = `/admin/users/${userId}/photo`

  useEffect(() => {
    if (enabled) request<{ photo: string | null }>(path, { token }).then((value) => setPhoto(value.photo)).catch((error: Error) => setMessage(error.message))
  }, [enabled, path, token])

  async function save(next: () => Promise<string | null>) {
    setBusy(true)
    setMessage('')
    try {
      const value = await next()
      await request(path, value ? { method: 'PUT', token, body: { photo: value } } : { method: 'DELETE', token })
      setPhoto(value)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo guardar la foto.')
    } finally { setBusy(false) }
  }

  return <section className="user-detail-section admin-photo">
    <span className="admin-photo-frame">{photo ? <img src={photo} alt="Foto del DIP" /> : <ImagePlus size={22} />}</span>
    <div><h3>Foto del DIP</h3><p>Formato carnet. La ven el titular y Administración; no se envía a las aplicaciones.</p>
      <div className="admin-photo-actions">
        <label className="button-quiet" aria-disabled={!enabled || busy}><ImagePlus size={14} />{photo ? 'Cambiar foto' : 'Subir foto'}
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={!enabled || busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void save(() => toCardPhoto(file)) }} /></label>
        {photo && <button type="button" className="button-danger" disabled={busy} onClick={() => void save(async () => null)}><Trash2 size={14} />Quitar</button>}
      </div>
      {message && <small role="alert">{message}</small>}
    </div>
  </section>
}
