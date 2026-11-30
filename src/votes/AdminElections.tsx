import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { FileText, Plus, Trash2 } from 'lucide-react'
import { Seal } from './Seal'
import { Acta, Papeleta } from './Documents'
import { ApiError, formatDate, request, statusText, type Election } from './types'

const CATEGORIES = [['generales', 'Generales · todas las identidades activas'], ['pleno', 'Usuario Pleno · 18 años o más'], ['joven', 'Joven · de 16 a 31 años'], ['junior', 'Junior · menores de 16'], ['junta', 'Junta · administración y moderación (voto nominal)']]
const emptyProposal = () => ({ key: crypto.randomUUID(), text: '', proposer: '', role: '' })

export function AdminElections({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [elections, setElections] = useState<Election[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [category, setCategory] = useState('generales')
  const [kind, setKind] = useState<'candidaturas' | 'consulta'>('candidaturas')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [closesAt, setClosesAt] = useState('')
  const [proposals, setProposals] = useState(() => [emptyProposal(), emptyProposal()])
  const [confirm, setConfirm] = useState('')
  const [document_, setDocument] = useState<{ type: 'papeleta' | 'acta'; election: Election } | null>(null)
  const used = kind === 'consulta' ? proposals.slice(0, 1) : proposals

  const failed = useCallback((failure: ApiError) => { if (failure.status === 401) onExpired(); else setError(failure.message) }, [onExpired])
  const load = useCallback(() => request<Election[]>('/admin/elections', { token }).then(setElections).catch(failed), [token, failed])
  useEffect(() => { if (token) void load() }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError(''); setConfirm('')
    try { await action(); await load(); return true } catch (failure) { failed(failure as ApiError); return false } finally { setBusy(false) }
  }
  async function create(event: FormEvent) {
    event.preventDefault()
    if (!closesAt) { setError('Indica la fecha y hora de cierre.'); return }
    const created = await run(() => request('/admin/elections', { method: 'POST', token, body: { category, kind, title, description, closesAt: new Date(closesAt).toISOString(), proposals: used } }))
    if (created) { setTitle(''); setDescription(''); setClosesAt(''); setProposals([emptyProposal(), emptyProposal()]) }
  }
  const update = (key: string, field: 'text' | 'proposer' | 'role', value: string) => setProposals((current) => current.map((item) => item.key === key ? { ...item, [field]: value } : item))
  /** Abrir y cerrar son irreversibles: se piden dos pulsaciones. */
  const confirmed = (id: string, action: () => void) => { if (confirm === id) action(); else setConfirm(id) }

  return <div className="ofi-page">
    <header className="ofi-hero"><Seal size={96} /><div><small>Junta Electoral</small><h1>Convocatorias</h1><p>Redacta, abre la urna y publica el acta. Abierta una votación, su papeleta ya no se puede modificar.</p></div></header>
    {error && <p className="ofi-error" role="alert">{error}</p>}
    <form className="ofi-card election-form" onSubmit={create}>
      <div className="ofi-card-head"><div><small>Nueva convocatoria</small><h2>Redactar papeleta</h2></div><Plus size={26} /></div>
      <div className="ofi-card-body">
        <div className="form-row">
          <label>Categoría<select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>Tipo<select value={kind} onChange={(event) => setKind(event.target.value as 'candidaturas' | 'consulta')}><option value="candidaturas">Elegir entre propuestas</option><option value="consulta">Consulta (Sí / No)</option></select></label>
          <label>Cierre de la urna<input type="datetime-local" value={closesAt} onChange={(event) => setClosesAt(event.target.value)} required /></label>
        </div>
        <label>Título<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required /></label>
        <label>Descripción<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} rows={2} /></label>
        {used.map((proposal, index) => <fieldset key={proposal.key}><legend>{kind === 'consulta' ? 'Propuesta consultada' : `Propuesta ${index + 1}`}</legend>
          <label>Propuesta<input value={proposal.text} onChange={(event) => update(proposal.key, 'text', event.target.value)} maxLength={160} required /></label>
          <label>Quién la propone<input value={proposal.proposer} onChange={(event) => update(proposal.key, 'proposer', event.target.value)} maxLength={120} required /></label>
          <label>Cargo o grupo (opcional)<input value={proposal.role} onChange={(event) => update(proposal.key, 'role', event.target.value)} maxLength={120} /></label>
          {kind === 'candidaturas' && proposals.length > 2 && <button type="button" className="ofi-link" onClick={() => setProposals((current) => current.filter((item) => item.key !== proposal.key))}><Trash2 size={14} />Quitar</button>}
        </fieldset>)}
        <div className="ofi-actions">{kind === 'candidaturas' && proposals.length < 12 && <button type="button" className="ofi-btn ofi-btn-light" onClick={() => setProposals((current) => [...current, emptyProposal()])}><Plus size={16} />Añadir propuesta</button>}<button type="submit" className="ofi-btn" disabled={busy}>Guardar borrador</button></div>
      </div>
    </form>
    {elections.length === 0 && <p className="ofi-empty">Todavía no hay convocatorias.</p>}
    <div className="election-grid">{elections.map((election) => <article className="ofi-card" key={election.id}>
      <div className="ofi-card-head"><div><small>{election.number} · {election.categoryLabel}</small><h2>{election.title}</h2></div><Seal size={44} /></div>
      <div className="ofi-card-body">
        <p className="election-state"><span className={`state-${election.status}`}>{statusText[election.status]}</span><span>Voto {election.nominal ? 'nominal' : 'secreto'}</span></p>
        <p>Cierre: {formatDate(election.closedAt || election.closesAt)}</p>
        {election.census !== null && <p>Han votado <strong>{election.participation}</strong> de {election.census}</p>}
        <div className="ofi-actions">
          <button type="button" className="ofi-btn ofi-btn-light" onClick={() => setDocument({ type: 'papeleta', election })}><FileText size={16} />Papeleta</button>
          {election.status === 'draft' && <><button type="button" className="ofi-btn" disabled={busy} onClick={() => confirmed(`open-${election.id}`, () => void run(() => request(`/admin/elections/${election.id}/open`, { method: 'POST', token })))}>{confirm === `open-${election.id}` ? 'Confirmar apertura' : 'Abrir la urna'}</button><button type="button" className="ofi-link" disabled={busy} onClick={() => confirmed(`del-${election.id}`, () => void run(() => request(`/admin/elections/${election.id}`, { method: 'DELETE', token })))}>{confirm === `del-${election.id}` ? 'Confirmar borrado' : 'Eliminar'}</button></>}
          {election.status === 'open' && <button type="button" className="ofi-btn" disabled={busy} onClick={() => confirmed(`close-${election.id}`, () => void run(() => request(`/admin/elections/${election.id}/close`, { method: 'POST', token })))}>{confirm === `close-${election.id}` ? 'Confirmar cierre' : 'Cerrar y escrutar'}</button>}
          {election.results && <button type="button" className="ofi-btn" onClick={() => setDocument({ type: 'acta', election })}>Acta de escrutinio</button>}
        </div>
      </div>
    </article>)}</div>
    {document_?.type === 'papeleta' && <Papeleta election={document_.election} onClose={() => setDocument(null)} />}
    {document_?.type === 'acta' && <Acta election={document_.election} onClose={() => setDocument(null)} />}
  </div>
}
