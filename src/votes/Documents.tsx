import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Printer, X } from 'lucide-react'
import { Seal } from './Seal'
import { formatDate, type Election } from './types'

function Sheet({ election, name, children, onClose }: { election: Election; name: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(<div className="doc-overlay" role="dialog" aria-modal="true" aria-label={name}>
    <div className="doc-tools"><button type="button" className="ofi-btn" onClick={() => window.print()}><Printer size={16} />Imprimir o guardar PDF</button><button type="button" className="ofi-btn ofi-btn-light" onClick={onClose} autoFocus><X size={16} />Cerrar</button></div>
    <article className="doc-sheet">
      <header className="doc-head"><Seal size={76} /><div><small>PlacetaID · Grupo de La Placeta · Junta Electoral</small><h1>{name}</h1></div><strong>{election.number}</strong></header>
      <div className="doc-band"><span>Categoría: {election.categoryLabel}</span><span>Voto {election.nominal ? 'nominal' : 'secreto'}</span></div>
      <div className="doc-body">
        <h2>{election.title}</h2>
        {election.description && <p>{election.description}</p>}
        <dl className="doc-dates"><div><dt>Apertura</dt><dd>{formatDate(election.openedAt)}</dd></div><div><dt>Cierre</dt><dd>{formatDate(election.closedAt || election.closesAt)}</dd></div></dl>
        {children}
      </div>
      <footer className="doc-foot"><Seal size={44} /><div><small>Código de verificación</small><strong>{election.verificationCode ? election.verificationCode.replace(/(.{4})(?=.)/g, '$1-') : 'BORRADOR SIN VALIDEZ'}</strong></div><Seal size={44} /></footer>
    </article>
  </div>, document.body)
}

export function BallotOptions({ election, selected, onSelect }: { election: Election; selected?: string; onSelect?: (id: string) => void }) {
  return <div className="ballot-options" role={onSelect ? 'radiogroup' : undefined} aria-label="Opciones de la papeleta">
    {election.kind === 'consulta' && <div className="ballot-question"><strong>{election.proposals[0].text}</strong><small>Propone: {election.proposals[0].proposer}{election.proposals[0].role && ` · ${election.proposals[0].role}`}</small></div>}
    {election.choices.map((choice) => {
      const proposal = election.kind === 'candidaturas' ? election.proposals.find((item) => item.id === choice.id) : undefined
      const content = <><span className="ballot-box" aria-hidden="true">{selected === choice.id ? '✕' : ''}</span><span><strong>{choice.label}</strong>{proposal && <small>Propone: {proposal.proposer}{proposal.role && ` · ${proposal.role}`}</small>}</span></>
      return onSelect
        ? <button key={choice.id} type="button" role="radio" aria-checked={selected === choice.id} className="ballot-option" onClick={() => onSelect(choice.id)}>{content}</button>
        : <div key={choice.id} className="ballot-option">{content}</div>
    })}
  </div>
}

export function Papeleta({ election, onClose }: { election: Election; onClose: () => void }) {
  return <Sheet election={election} name="Papeleta oficial" onClose={onClose}>
    <BallotOptions election={election} />
    <p className="doc-note">{election.nominal ? 'Votación de la Junta: el nombre y el sentido del voto constan en el acta.' : 'Voto secreto: esta papeleta no lleva nombre ni DIP.'} La copia impresa es informativa; el voto se deposita en PlacetaID.</p>
  </Sheet>
}

export function Acta({ election, onClose }: { election: Election; onClose: () => void }) {
  const results = election.results!
  const census = election.census || 0
  const valid = results.totals.filter((item) => item.id !== 'blanco')
  const top = Math.max(0, ...valid.map((item) => item.votes))
  const winners = valid.filter((item) => item.votes === top && top > 0)
  const percent = (part: number, total: number) => total ? `${((part / total) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %` : '0 %'
  return <Sheet election={election} name="Acta de escrutinio" onClose={onClose}>
    <dl className="doc-dates doc-figures"><div><dt>Censo</dt><dd>{census}</dd></div><div><dt>Votantes</dt><dd>{results.voters}</dd></div><div><dt>Participación</dt><dd>{percent(results.voters, census)}</dd></div><div><dt>Abstención</dt><dd>{Math.max(0, census - results.voters)}</dd></div></dl>
    <table className="doc-table"><thead><tr><th>Opción</th><th>Votos</th><th>%</th></tr></thead><tbody>
      {results.totals.map((item) => <tr key={item.id}><td>{item.label}<span className="doc-bar" style={{ width: percent(item.votes, results.voters).replace(',', '.').replace(' ', '') }} /></td><td>{item.votes}</td><td>{percent(item.votes, results.voters)}</td></tr>)}
    </tbody></table>
    <p className="doc-verdict">{winners.length === 0 ? 'No se han emitido votos a ninguna opción.' : winners.length > 1 ? `Empate entre: ${winners.map((item) => item.label).join(' · ')}.` : `Opción más votada: ${winners[0].label}.`}</p>
    {results.nominal && <table className="doc-table"><thead><tr><th>Miembro de la Junta</th><th>Cargo</th><th>Voto</th></tr></thead><tbody>
      {results.nominal.map((item, index) => <tr key={index}><td>{item.name}</td><td>{item.role}</td><td>{item.choice}</td></tr>)}
    </tbody></table>}
    <div className="doc-signs"><span>Presidencia de la mesa</span><span>Secretaría</span><span>Vocalía</span></div>
  </Sheet>
}
