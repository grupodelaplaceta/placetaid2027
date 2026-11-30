import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, FileText, LockKeyhole, Mail, SearchCheck } from 'lucide-react'
import { Seal } from './Seal'
import { Acta, BallotOptions, Papeleta } from './Documents'
import { ApiError, formatDate, request, statusText, type Category, type Election } from './types'

type Census = { voter: { name: string; age: number | null; categories: string[] }; categories: Category[]; elections: Election[] }
const STEPS = ['Papeleta', 'Sobre', 'Urna', 'Justificante']

function Booth({ election, onExit }: { election: Election; onExit: () => void }) {
  const [step, setStep] = useState(0)
  const [choice, setChoice] = useState('')
  const [receipt, setReceipt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = election.choices.find((item) => item.id === choice)

  async function cast() {
    setBusy(true); setError('')
    try {
      const response = await request<{ receipt: string }>(`/public/elections/${election.id}/vote`, { method: 'POST', body: { choice } })
      setReceipt(response.receipt); setStep(3)
    } catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }

  return <section className="booth">
    {step < 3 && <button type="button" className="ofi-link" onClick={onExit}><ArrowLeft size={15} />Salir de la cabina sin votar</button>}
    <ol className="booth-steps">{STEPS.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className={index < step ? 'is-done' : ''}><span>{index < step ? <Check size={14} /> : index + 1}</span>{label}</li>)}</ol>
    <div className="ofi-card">
      <div className="ofi-card-head"><div><small>{election.number} · {election.categoryLabel} · Voto {election.nominal ? 'nominal' : 'secreto'}</small><h2>{election.title}</h2></div><Seal size={52} /></div>
      <div className="ofi-card-body">
        {step === 0 && <>
          {election.description && <p>{election.description}</p>}
          <p><strong>Marca una sola opción.</strong></p>
          <BallotOptions election={election} selected={choice} onSelect={setChoice} />
          <button type="button" className="ofi-btn" disabled={!choice} onClick={() => setStep(1)}><Mail size={16} />Meter en el sobre</button>
        </>}
        {step === 1 && <>
          <div className="envelope"><Seal size={64} /><strong>Sobre de votación</strong><small>{election.number}</small></div>
          <p>Tu papeleta: <strong>{selected?.label}</strong></p>
          <div className="ofi-actions"><button type="button" className="ofi-btn ofi-btn-light" onClick={() => setStep(0)}>Cambiar papeleta</button><button type="button" className="ofi-btn" onClick={() => setStep(2)}>Cerrar el sobre<ArrowRight size={16} /></button></div>
        </>}
        {step === 2 && <>
          <div className="urn"><span className="urn-envelope" /><span className="urn-box"><Seal size={60} /></span></div>
          <p>{election.nominal ? 'Voto nominal: tu nombre y tu voto constarán en el acta de la Junta.' : 'Voto secreto: la urna no guarda tu nombre junto a la papeleta.'} <strong>Una vez depositado no se puede cambiar.</strong></p>
          {error && <p className="ofi-error" role="alert">{error}</p>}
          <div className="ofi-actions"><button type="button" className="ofi-btn ofi-btn-light" disabled={busy} onClick={() => setStep(1)}>Atrás</button><button type="button" className="ofi-btn" disabled={busy} onClick={() => void cast()}>{busy ? 'Depositando…' : 'Depositar en la urna'}</button></div>
        </>}
        {step === 3 && <div className="receipt">
          <Seal size={96} /><h3>Has votado</h3><p>Justificante de participación</p><strong>{receipt}</strong>
          <small>Acredita que has votado, no qué has votado.</small>
          <button type="button" className="ofi-btn" onClick={onExit}>Volver a las votaciones</button>
        </div>}
      </div>
    </div>
  </section>
}

function Verifier({ initial }: { initial: string }) {
  const [code, setCode] = useState(initial)
  const [result, setResult] = useState<{ authentic: boolean; election: Election } | null>(null)
  const [error, setError] = useState('')
  async function verify(event: FormEvent) {
    event.preventDefault(); setResult(null); setError('')
    const clean = code.replace(/[^0-9a-f]/gi, '')
    if (clean.length !== 12) { setError('El código tiene 12 caracteres.'); return }
    try { setResult(await request(`/public/elections/verify/${clean}`)) } catch (failure) { setError((failure as Error).message) }
  }
  return <section className="ofi-card verifier">
    <div className="ofi-card-head"><div><small>Comprobación pública</small><h2>Verificar una papeleta o un acta</h2></div><SearchCheck size={30} /></div>
    <div className="ofi-card-body">
      <form className="verify-form" onSubmit={verify}><input aria-label="Código de verificación" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" maxLength={14} /><button className="ofi-btn" type="submit">Verificar</button></form>
      {error && <p className="ofi-error" role="alert">{error}</p>}
      {result && <p className={result.authentic ? 'ofi-ok' : 'ofi-error'} role="status">{result.authentic ? `Documento auténtico: ${result.election.number} · ${result.election.title} (${result.election.categoryLabel}, ${statusText[result.election.status].toLowerCase()}).` : `Atención: los datos de ${result.election.number} no coinciden con los publicados al abrir la urna.`}</p>}
    </div>
  </section>
}

export function Elections({ onLogin }: { onLogin: () => void }) {
  const [data, setData] = useState<Census | null>(null)
  const [needsLogin, setNeedsLogin] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [booth, setBooth] = useState<Election | null>(null)
  const [document_, setDocument] = useState<{ type: 'papeleta' | 'acta'; election: Election } | null>(null)
  const initialCode = new URLSearchParams(window.location.search).get('verificar') || ''

  const load = useCallback(() => {
    request<Census>('/public/elections').then((value) => { setData(value); setError(''); setNeedsLogin(false) })
      .catch((failure: ApiError) => { if (failure.status === 401) setNeedsLogin(true); else setError(failure.message) })
  }, [])
  useEffect(load, [load])

  async function openActa(election: Election) {
    try { setDocument({ type: 'acta', election: await request<Election>(`/public/elections/${election.id}`) }) }
    catch (failure) { setError((failure as Error).message) }
  }

  const visible = data?.elections.filter((item) => filter === 'all' || item.category === filter) || []
  return <div className="ofi-page">
    <header className="ofi-hero"><Seal size={120} /><div><small>Junta Electoral · Grupo de La Placeta</small><h1>Votaciones oficiales</h1><p>Censo, papeleta, sobre, urna y acta de escrutinio.</p></div></header>
    {booth ? <Booth election={booth} onExit={() => { setBooth(null); load() }} /> : <>
      {needsLogin && <section className="ofi-card"><div className="ofi-card-body"><LockKeyhole size={24} /><h2>Identifícate para consultar el censo</h2><p>Entra con tu DIP, sin venir desde otra aplicación, y vuelve a esta pantalla.</p><button type="button" className="ofi-btn" onClick={onLogin}>Ir a identificarme<ArrowRight size={16} /></button></div></section>}
      {error && <p className="ofi-error" role="alert">{error} <button type="button" className="ofi-link" onClick={load}>Reintentar</button></p>}
      {!data && !needsLogin && !error && <p className="ofi-loading">Consultando el censo…</p>}
      {data && !needsLogin && <>
        <section className="censo"><div><small>Tu inscripción en el censo</small><strong>{data.voter.name}</strong></div>
          <ul>{data.categories.map((category) => <li key={category.id} className={category.eligible ? 'is-in' : ''}><strong>{category.label}</strong><small>{category.rule}</small><span>{category.eligible ? 'Inscrito' : 'No inscrito'}</span></li>)}</ul>
        </section>
        <nav className="ofi-tabs" aria-label="Filtrar por categoría">{[{ id: 'all', label: 'Todas' }, ...data.categories.filter((item) => item.eligible)].map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}</nav>
        {visible.length === 0 && <p className="ofi-empty">No hay votaciones convocadas para tu censo en este momento.</p>}
        <div className="election-grid">{visible.map((election) => <article className="ofi-card" key={election.id}>
          <div className="ofi-card-head"><div><small>{election.number} · {election.categoryLabel}</small><h2>{election.title}</h2></div><Seal size={44} /></div>
          <div className="ofi-card-body">
            <p className="election-state"><span className={`state-${election.status}`}>{statusText[election.status]}</span><span>Voto {election.nominal ? 'nominal' : 'secreto'}</span></p>
            <p>{election.status === 'open' ? 'Cierra el' : 'Cerrada el'} {formatDate(election.closedAt || election.closesAt)}</p>
            {election.receipt && <p className="ofi-ok"><Check size={15} />Has votado · justificante {election.receipt}</p>}
            <div className="ofi-actions">
              <button type="button" className="ofi-btn ofi-btn-light" onClick={() => setDocument({ type: 'papeleta', election })}><FileText size={16} />Papeleta</button>
              {election.status === 'open' && !election.receipt && <button type="button" className="ofi-btn" onClick={() => setBooth(election)}>Entrar a votar<ArrowRight size={16} /></button>}
              {election.status === 'closed' && <button type="button" className="ofi-btn" onClick={() => void openActa(election)}>Ver el acta</button>}
            </div>
          </div>
        </article>)}</div>
      </>}
      <Verifier initial={initialCode} />
    </>}
    {document_?.type === 'papeleta' && <Papeleta election={document_.election} onClose={() => setDocument(null)} />}
    {document_?.type === 'acta' && document_.election.results && <Acta election={document_.election} onClose={() => setDocument(null)} />}
  </div>
}
