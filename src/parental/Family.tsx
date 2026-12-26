import { useCallback, useEffect, useState } from 'react'
import { request } from '../votes/types'

type Friend = { id: string; alias: string; nombre: string; estado: 'pendiente' | 'aprobado' | 'rechazado' }
type Account = {
  iban: string; nombre: string; saldo: number; bloqueada: boolean; aprobarAmigos: boolean
  limiteOperacion: number | null; limiteDia: number | null; limiteMes: number | null
  membresia: { estado: string; cuota: number } | null; amigos: Friend[]
  compras?: { id: string; titulo: string; precio: number }[]
}
type Data = { minors: { name: string; dip: string }[]; accounts: Account[] | null }

export function Family() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { setData(await request<Data>('/public/family')); setError('') }
    catch (failure) { setError((failure as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])

  async function order(body: Record<string, unknown>, done: string) {
    setBusy(true); setNotice(''); setError('')
    try { await request('/public/family', { method: 'POST', body }); await load(); setNotice(done) }
    catch (failure) { setError((failure as Error).message) } finally { setBusy(false) }
  }

  return <section className="w-panel">
    <h2>Familia</h2><p>Los menores a tu cargo, sus placetas y su control parental.</p>
    {error && <p role="alert" className="w-badge is-off">{error}</p>}
    {notice && <p role="status" className="w-badge is-ok">{notice}</p>}
    {!data && !error && <p className="w-empty">Cargando…</p>}
    {!data && error && <button type="button" className="button-primary" onClick={() => void load()}>Probar otra vez</button>}
    {data && !data.minors.length && <p className="w-empty">No tienes menores dados de alta.</p>}
    {data && data.minors.length > 0 && <ul>{data.minors.map((minor) => <li className="w-row" key={minor.dip}><span className="w-text"><strong>{minor.name}</strong><small>DIP {minor.dip}</small></span></li>)}</ul>}
    {data?.accounts?.map((account) => <AccountCard key={JSON.stringify(account)} account={account} busy={busy} order={order} />)}
  </section>
}

function Toggle({ label, detail, checked, disabled, onChange }: { label: string; detail: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return <div className="w-row"><span className="w-text"><strong>{label}</strong><small>{detail}</small></span>
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={`switch ${checked ? 'switch-on' : ''}`} onClick={() => onChange(!checked)}><span /></button>
  </div>
}

function AccountCard({ account, busy, order }: { account: Account; busy: boolean; order: (body: Record<string, unknown>, done: string) => Promise<void> }) {
  const [limits, setLimits] = useState(() => [account.limiteOperacion, account.limiteDia, account.limiteMes].map((value) => value === null ? '' : String(value)))
  const control = (bloqueada: boolean, done: string) => order({
    accion: 'control', iban: account.iban, bloqueada,
    limiteOperacion: limits[0] || null, limiteDia: limits[1] || null, limiteMes: limits[2] || null,
  }, done)
  return <div className="w-group">
    <h3>{account.nombre} · {account.saldo} Pz</h3>
    <p><small>{account.iban}</small></p>
    <Toggle label="Bloquear la cuenta" detail="No podrá enviar placetas" checked={account.bloqueada} disabled={busy} onChange={(value) => void control(value, value ? 'Cuenta bloqueada.' : 'Cuenta desbloqueada.')} />
    <Toggle label="Yo apruebo sus amigos" detail="Activado de entrada con menos de 7 años" checked={account.aprobarAmigos} disabled={busy}
      onChange={(value) => void order({ accion: 'modo', iban: account.iban, aprobar: value }, 'Guardado.')} />
    <form onSubmit={(event) => { event.preventDefault(); void control(account.bloqueada, 'Límites guardados.') }}>
      {['Cada vez', 'Al día', 'Al mes'].map((label, index) => <label className="field-label" key={label}>{label} (Pz)
        <input className="modal-input" type="number" min="0" step="0.01" inputMode="decimal" value={limits[index]} onChange={(event) => setLimits(limits.map((value, i) => i === index ? event.target.value : value))} /></label>)}
      <p><small>Vacío: el límite que marcan las normas.</small></p>
      <button type="submit" className="button-primary" disabled={busy}>Guardar límites</button>
    </form>
    {account.membresia && account.membresia.estado !== 'active' && <button type="button" className="button-primary" disabled={busy} onClick={() => void order({ accion: 'cuota', iban: account.iban }, 'Cuota al día.')}>
      {account.membresia.cuota > 0 ? `Pagar cuota (${account.membresia.cuota} Pz de su cuenta)` : 'Activar cuenta'}
    </button>}
    {account.compras?.length ? <ul>{account.compras.map((buy) => <li className="w-row" key={buy.id}>
      <span className="w-text"><strong>{buy.titulo}</strong><small>Quiere comprarla por {buy.precio} Pz</small></span>
      <button type="button" className="button-primary" disabled={busy} onClick={() => void order({ accion: 'compra', id: buy.id, aprobar: true }, 'Compra aprobada y pagada.')}>Aprobar</button>
      <button type="button" className="button-danger" disabled={busy} onClick={() => void order({ accion: 'compra', id: buy.id, aprobar: false }, 'Compra rechazada.')}>Rechazar</button>
    </li>)}</ul> : null}
    <ul>{account.amigos.filter((friend) => friend.estado !== 'rechazado').map((friend) => <li className="w-row" key={friend.id}>
      <span className="w-text"><strong>{friend.alias}</strong><small>{friend.estado === 'pendiente' ? `Pide ser su amigo: ${friend.nombre}` : friend.nombre}</small></span>
      {friend.estado === 'pendiente' && <button type="button" className="button-primary" disabled={busy} onClick={() => void order({ accion: 'amigo', id: friend.id, aprobar: true }, 'Amigo aprobado.')}>Aprobar</button>}
      <button type="button" className="button-danger" disabled={busy} onClick={() => void order({ accion: 'amigo', id: friend.id, aprobar: false }, 'Amigo quitado.')}>{friend.estado === 'pendiente' ? 'Rechazar' : 'Quitar'}</button>
    </li>)}</ul>
  </div>
}
