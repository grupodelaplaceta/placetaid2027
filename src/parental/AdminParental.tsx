import { useCallback, useEffect, useState } from 'react'
import { request } from '../votes/types'

type Item = {
  id: string; status: 'pending' | 'approving' | 'approved' | 'rejected'; name: string | null; surname: string | null; birthDate: string | null
  age: number | null; createdAt: string; lastReviewedAt: string | null; tutor: { name: string; dip: string } | null; minorDip: string | null
}
const day = (value: string | null) => value ? new Date(value).toLocaleDateString('es-ES') : '—'
const status = { pending: 'Pendiente', approving: 'En curso', approved: 'Aprobada', rejected: 'Rechazada' }
const MONTH = 30 * 24 * 60 * 60 * 1000

export function AdminParental({ token }: { token: string }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { setItems((await request<{ requests: Item[] }>('/admin/parental', { token })).requests); setError('') }
    catch (failure) { setError((failure as Error).message) }
  }, [token])
  useEffect(() => { void load() }, [load])

  async function review(item: Item) {
    setBusy(true)
    try {
      await request(`/admin/parental/${item.id}/review`, { method: 'POST', token, body: {} })
      await load()
    } catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }

  return <div className="ofi">
    <h1>Control Parental</h1>
    <p>Altas de menores de 16 hechas por su tutor. Son inmediatas; cada una se revisa una vez al mes.</p>
    {error && <p role="alert">{error}</p>}
    {items && !items.length && <p>No hay solicitudes.</p>}
    <div className="election-grid">{items?.map((item) => <article className="ofi-card" key={item.id}>
      <div className="ofi-card-head"><div><small>{status[item.status]} · {day(item.createdAt)}</small><h2>{item.name ? `${item.name} ${item.surname}` : 'Datos borrados'}</h2></div></div>
      <div className="ofi-card-body">
        <p>Nacimiento: {day(item.birthDate)}{item.age !== null && ` (${item.age} años)`}</p>
        <p>Tutor: {item.tutor ? `${item.tutor.name} · ${item.tutor.dip}` : '—'}</p>
        {item.minorDip && <p>DIP del menor: <strong>{item.minorDip}</strong></p>}
        {item.status === 'approved' && <p>Última revisión: {day(item.lastReviewedAt)}{(!item.lastReviewedAt || Date.now() - Date.parse(item.lastReviewedAt) > MONTH) && <strong> · toca revisar</strong>}</p>}
        <div className="ofi-actions">
          {item.status === 'approved' && <button type="button" className="ofi-btn" disabled={busy} onClick={() => void review(item)}>Marcar revisada</button>}
        </div>
      </div>
    </article>)}</div>
  </div>
}
