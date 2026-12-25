import { useEffect, useState, type ReactNode } from 'react'
import { AppWindow, ArrowRight, Check, ChevronRight, Copy, Fingerprint, KeyRound, LockKeyhole, LogOut, Monitor, ShieldCheck, Smartphone, UserRound, Users, Vote } from 'lucide-react'
import { DipCard } from './DipCard'
import { Family } from '../parental/Family'
import { request, type Election } from '../votes/types'

export type WalletSection = 'dip' | 'data' | 'consents' | 'apps' | 'security' | 'family'
export type Holder = {
  name: string; surname: string; dip: string; placeid: string; birthDate: string; age: number | null
  email: string; phone: string; role: string; status: string; verified: boolean; lastAccess: string
  methods: { mobile: boolean; authenticator: boolean; desktop: boolean }
}
export type Permission = { field: string; label: string; state: 'required' | 'granted' | 'off' | 'unavailable'; updated: string }
export type WalletApp = { id: string; name: string; category: string; initials: string; logoUrl?: string; allowed: boolean; reason: string; permissions: Permission[] }

export const prettyDate = (value: string, withTime = true) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value
  return new Date(value).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', ...(withTime && value.includes('T') ? { hour: '2-digit', minute: '2-digit' } : {}) })
}

const MENU = [['dip', 'Mi DIP', Fingerprint], ['data', 'Mis datos', UserRound], ['consents', 'Autorizaciones', ShieldCheck], ['apps', 'Aplicaciones', AppWindow], ['security', 'Seguridad', LockKeyhole]] as const
const AppIcon = ({ app }: { app: WalletApp }) => <span className="app-mark">{app.logoUrl ? <img src={app.logoUrl} alt="" /> : app.initials}</span>
const Row = ({ icon, title, detail, children }: { icon: ReactNode; title: string; detail: ReactNode; children?: ReactNode }) =>
  <li className="w-row"><span className="w-icon">{icon}</span><span className="w-text"><strong>{title}</strong><small>{detail}</small></span>{children}</li>

type Props = {
  holder: Holder; apps: WalletApp[]; section: WalletSection; onSection: (section: WalletSection) => void
  onConsent: (appId: string, field: string, decision: 'granted' | 'revoked') => void
  onVote: () => void; onLogout: () => void; onCopy: (label: string, value: string) => void
}

export function Wallet({ holder, apps, section, onSection, onConsent, onVote, onLogout, onCopy }: Props) {
  const [pending, setPending] = useState<Election[]>([])
  const [photo, setPhoto] = useState<string | null>(null)
  useEffect(() => {
    request<{ photo: string | null }>('/public/photo').then((value) => setPhoto(value.photo)).catch(() => setPhoto(null))
  }, [holder.dip])
  useEffect(() => {
    // Aviso de urnas abiertas sin votar; si falla, simplemente no se muestra.
    request<{ elections: Election[] }>('/public/elections').then((value) => setPending(value.elections.filter((item) => item.status === 'open' && !item.receipt))).catch(() => setPending([]))
  }, [])
  const withData = apps.filter((app) => app.permissions.length)
  const granted = apps.flatMap((app) => app.permissions).filter((item) => item.state === 'granted' || item.state === 'required').length
  const data: [string, string][] = [
    ['Nombre', holder.name], ['Apellidos', holder.surname], ['DIP', holder.dip], ['PlacetaID', holder.placeid],
    ['Fecha de nacimiento', holder.birthDate ? prettyDate(holder.birthDate, false) : ''], ['Correo electrónico', holder.email], ['Teléfono', holder.phone], ['Tipo de usuario', holder.role],
  ]

  const adult = holder.age !== null && holder.age >= 18

  return <div className="wallet">
    <header className="w-head"><span className="w-avatar" aria-hidden="true">{holder.name.slice(0, 1)}{holder.surname.slice(0, 1)}</span><div><small>Tu PlacetaID</small><h1>Hola, {holder.name || 'titular'}</h1></div></header>
    <nav className="w-menu" aria-label="Mi PlacetaID">
      {MENU.map(([id, label, Icon]) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={() => onSection(id)}><Icon size={19} /><span>{label}</span></button>)}
      {adult && <button type="button" aria-current={section === 'family' ? 'page' : undefined} onClick={() => onSection('family')}><Users size={19} /><span>Familia</span></button>}
      <button type="button" onClick={onVote}><Vote size={19} /><span>Votar</span></button>
    </nav>

    <div className="w-content">
      {section === 'dip' && <div className="w-home">
        <DipCard photo={photo} name={holder.name} surname={holder.surname} dip={holder.dip} birth={holder.birthDate ? prettyDate(holder.birthDate, false) : ''} age={holder.age === null ? '' : `${holder.age} años`} placeid={holder.placeid} role={holder.role} status={holder.status} verified={holder.verified} onCopy={() => onCopy('DIP', holder.dip)} />
        <div className="w-side">
          {!photo && <p className="w-photo-note">Tu DIP aún no tiene foto. La añade Administración.</p>}
          {!holder.methods.authenticator && <button type="button" className="w-tip" onClick={() => onSection('security')}><KeyRound size={22} /><span><strong>Activa el Autentificador</strong><small>Es más seguro que entrar solo con contraseña.</small></span><ArrowRight size={18} /></button>}
          {pending.length > 0 && <button type="button" className="w-alert" onClick={onVote}><Vote size={22} /><span><strong>{pending.length === 1 ? 'Tienes una votación abierta' : `Tienes ${pending.length} votaciones abiertas`}</strong><small>{pending[0].title}</small></span><ArrowRight size={18} /></button>}
          <div className="w-actions">
            {([
              ...(adult ? [['family', 'Familia', 'Menores a tu cargo', Users, () => onSection('family')] as const] : []),
              ['data', 'Mis datos', 'Consulta y copia', UserRound, () => onSection('data')],
              ['consents', 'Autorizaciones', granted === 1 ? '1 dato compartido' : `${granted} datos compartidos`, ShieldCheck, () => onSection('consents')],
              ['apps', 'Aplicaciones', apps.filter((app) => app.allowed).length === 1 ? '1 disponible' : `${apps.filter((app) => app.allowed).length} disponibles`, AppWindow, () => onSection('apps')],
              ['security', 'Seguridad', 'Métodos de acceso', LockKeyhole, () => onSection('security')],
              ['vote', 'Votaciones', 'Censo, papeletas y actas', Vote, onVote],
            ] as const).map(([id, title, detail, Icon, open]) => <button key={id} type="button" className={`tone-${id}`} onClick={open}><span><Icon size={21} /></span><div><strong>{title}</strong><small>{detail}</small></div><ChevronRight size={18} /></button>)}
          </div>
        </div>
      </div>}

      {section === 'family' && adult && <Family />}

      {section === 'data' && <section className="w-panel"><h2>Mis datos</h2><p>Si algún dato es incorrecto, pide a Administración que lo corrija.</p>
        <ul>{data.map(([label, value]) => <li className="w-row" key={label}><span className="w-text"><small>{label}</small><strong>{value || 'No registrado'}</strong></span>{value && <button type="button" className="icon-button" aria-label={`Copiar ${label}`} onClick={() => onCopy(label, value)}><Copy size={16} /></button>}</li>)}</ul>
      </section>}

      {section === 'consents' && <section className="w-panel"><h2>Autorizaciones</h2><p>Decide qué datos protegidos recibe cada aplicación.</p>
        {withData.length === 0 && <p className="w-empty">Ninguna aplicación pide datos protegidos.</p>}
        {withData.map((app) => <div className="w-group" key={app.id}><h3><AppIcon app={app} />{app.name}</h3>
          <ul>{app.permissions.map((item) => <li className="w-row" key={item.field}><span className="w-text"><strong>{item.label}</strong><small>{item.state === 'required' ? 'Obligatorio: se envía en cada acceso' : item.state === 'unavailable' ? 'No se comparte' : item.state === 'granted' ? `Autorizado${item.updated ? ` el ${prettyDate(item.updated)}` : ''}` : 'No autorizado'}</small></span>
            {item.state === 'required' ? <span className="w-badge">Obligatorio</span> : item.state !== 'unavailable' && <button type="button" role="switch" aria-checked={item.state === 'granted'} aria-label={`${item.label} para ${app.name}`} className={`switch ${item.state === 'granted' ? 'switch-on' : ''}`} onClick={() => onConsent(app.id, item.field, item.state === 'granted' ? 'revoked' : 'granted')}><span /></button>}
          </li>)}</ul>
        </div>)}
      </section>}

      {section === 'apps' && <section className="w-panel"><h2>Aplicaciones</h2><p>Servicios que usan PlacetaID y si puedes entrar en ellos.</p>
        {apps.length === 0 && <p className="w-empty">Todavía no hay aplicaciones.</p>}
        <ul>{apps.map((app) => <li className="w-row" key={app.id}><AppIcon app={app} /><span className="w-text"><strong>{app.name}</strong><small>{app.allowed ? app.category : app.reason}</small></span><span className={`w-badge ${app.allowed ? 'is-ok' : 'is-off'}`}>{app.allowed ? <><Check size={12} />Disponible</> : 'Sin acceso'}</span>{app.permissions.length > 0 && <button type="button" className="icon-button" aria-label={`Autorizaciones de ${app.name}`} onClick={() => onSection('consents')}><ArrowRight size={16} /></button>}</li>)}</ul>
      </section>}

      {section === 'security' && <section className="w-panel"><h2>Seguridad</h2><p>Métodos con los que confirmas tu acceso.</p>
        <ul>
          <Row icon={<Smartphone size={18} />} title="PlacetaID Móvil" detail={holder.methods.mobile ? 'Vinculado' : 'Sin vincular'} />
          <Row icon={<Monitor size={18} />} title="PlacetaID Desktop" detail={holder.methods.desktop ? 'Vinculado' : 'Sin vincular'} />
          <Row icon={<KeyRound size={18} />} title="Autentificador" detail={holder.methods.authenticator ? 'Activo' : 'Sin activar. Recomendado: pide a Administración que te lo active'} />
          <Row icon={<LockKeyhole size={18} />} title="Contraseña" detail="Pide a un responsable un enlace para cambiarla" />
          {holder.lastAccess && <Row icon={<ShieldCheck size={18} />} title="Último acceso" detail={prettyDate(holder.lastAccess)} />}
        </ul>
        <button type="button" className="button-danger" onClick={onLogout}><LogOut size={16} />Cerrar sesión</button>
      </section>}
    </div>
  </div>
}
