import { BadgeCheck, Copy, Eye, EyeOff, Clock3 } from 'lucide-react'
import { useState } from 'react'
import { Seal } from '../votes/Seal'

type Props = {
  name: string; surname: string; dip: string; birth: string; age: string; placeid: string; role: string; status: string; verified: boolean
  onCopy?: () => void
  /** Muestra decorativa: sin controles. */
  sample?: boolean
  photo?: string | null
}

/** Carnet del titular con proporciones de tarjeta; el número se muestra solo si se pide. */
export function DipCard({ name, surname, dip, birth, age, placeid, role, status, verified, onCopy, sample, photo }: Props) {
  const [visible, setVisible] = useState(false)
  const fields: [string, string][] = [['Nombre', name], ['Apellidos', surname], ['Nacimiento', birth], ['Edad', age], ['Tipo', role], ['PlacetaID', placeid]]
  return <article className="dip" aria-label="DIP digital">
    <header><Seal size={40} /><div><strong>DIP digital</strong><span>Grupo de La Placeta</span></div><em className={status === 'Activo' ? '' : 'is-off'}>{status}</em></header>
    <div className="dip-body">
      {photo ? <img className="dip-photo" src={photo} alt={`Foto de ${name} ${surname}`} /> : <span className="dip-photo is-empty">{name.slice(0, 1)}{surname.slice(0, 1)}<small>Sin foto</small></span>}
      <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
    </div>
    <div className="dip-number"><div><span>Número DIP</span><strong>{visible ? dip : dip.replace(/.(?=.{3})/g, '•')}</strong></div>
      {!sample && <button type="button" aria-label={visible ? 'Ocultar DIP' : 'Mostrar DIP'} aria-pressed={visible} onClick={() => setVisible((value) => !value)}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button>}
      {onCopy && <button type="button" aria-label="Copiar DIP" onClick={onCopy}><Copy size={19} /></button>}
    </div>
    <footer className={verified ? 'is-ok' : ''}>{verified ? <BadgeCheck size={16} /> : <Clock3 size={16} />}{verified ? 'Identidad verificada' : 'Identidad pendiente de verificar'}</footer>
  </article>
}
