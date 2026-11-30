export type Choice = { id: string; label: string }
export type Results = { voters: number; totals: (Choice & { votes: number })[]; nominal?: { name: string; role: string; choice: string }[] }
export type Election = {
  id: string; number: string; category: string; categoryLabel: string; nominal: boolean
  kind: 'candidaturas' | 'consulta'; title: string; description: string
  proposals: { id: string; text: string; proposer: string; role: string }[]; choices: Choice[]
  status: 'draft' | 'open' | 'closed'; openedAt: string | null; closesAt: string; closedAt: string | null
  census: number | null; verificationCode: string | null
  receipt?: string | null; participation?: number; results?: Results
}
export type Category = { id: string; label: string; rule: string; eligible: boolean }

export const formatDate = (value: string | null) => value
  ? new Date(value).toLocaleString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : 'Sin abrir'
export const statusText = { draft: 'Borrador', open: 'Urna abierta', closed: 'Escrutada' } as const

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}
export async function request<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: init.method || 'GET',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.method && init.method !== 'GET' ? JSON.stringify(init.body || {}) : undefined,
  }).catch(() => { throw new ApiError('No se pudo conectar con PlacetaID.', 0) })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(payload.message || 'La operación no se pudo completar.', response.status)
  return payload as T
}
