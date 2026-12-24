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
  const [notice, setNotice] = useState<{ text: string; url?: string } | null>(null)
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { setItems((await request<{ requests: Item[] }>('/admin/parental', { token })).requests); setError('') }
    catch (failure) { setError((failure as Error).message) }
  }, [token])
  useEffect(() => { void load() }, [load])

  async function act(item: Item, action: 'approve' | 'reject' | 'review') {
    if (action !== 'review' && confirm !== `${action}-${item.id}`) return setConfirm(`${action}-${item.id}`)
    setBusy(true); setConfirm(''); setNotice(null)
    try {
      const result = await request<{ dip?: string; emailed?: boolean; url?: string }>(`/admin/parental/${item.id}/${action}`, { method: 'POST', token, body: {} })
      if (action === 'approve') setNotice({ text: result.emailed ? `DIP ${result.dip} creado. El tutor ha recibido el enlace por correo.` : `DIP ${result.dip} creado. Entrega este enlace al tutor (un solo uso, 48 horas):`, url: result.url })
      await load()
    } catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }

  return <div className="ofi">
    <h1>Control Parental</h1>
    <p>Altas de menores de 16 pedidas por su tutor. Comprueba la tutela antes de aprobar. Cada alta aprobada se revisa una vez al mes.</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice.text} {notice.url && <input readOnly value={notice.url} onFocus={(event) => event.target.select()} aria-label="Enlace para el tutor" style={{ width: '100%' }} />}</p>}
    {items && !items.length && <p>No hay solicitudes.</p>}
    <div className="election-grid">{items?.map((item) => <article className="ofi-card" key={item.id}>
      <div className="ofi-card-head"><div><small>{status[item.status]} · {day(item.createdAt)}</small><h2>{item.name ? `${item.name} ${item.surname}` : 'Datos borrados'}</h2></div></div>
      <div className="ofi-card-body">
        <p>Nacimiento: {day(item.birthDate)}{item.age !== null && ` (${item.age} años)`}</p>
        <p>Tutor: {item.tutor ? `${item.tutor.name} · ${item.tutor.dip}` : '—'}</p>
        {item.minorDip && <p>DIP del menor: <strong>{item.minorDip}</strong></p>}
        {item.status === 'approved' && <p>Última revisión: {day(item.lastReviewedAt)}{(!item.lastReviewedAt || Date.now() - Date.parse(item.lastReviewedAt) > MONTH) && <strong> · toca revisar</strong>}</p>}
        <div className="ofi-actions">
          {item.status === 'pending' && <>
            <button type="button" className="ofi-btn" disabled={busy} onClick={() => void act(item, 'approve')}>{confirm === `approve-${item.id}` ? 'Confirmar alta' : 'Aprobar'}</button>
            <button type="button" className="ofi-link" disabled={busy} onClick={() => void act(item, 'reject')}>{confirm === `reject-${item.id}` ? 'Confirmar rechazo' : 'Rechazar'}</button>
          </>}
          {item.status === 'approved' && <button type="button" className="ofi-btn" disabled={busy} onClick={() => void act(item, 'review')}>Marcar revisada</button>}
        </div>
      </div>
    </article>)}</div>
  </div>
}
