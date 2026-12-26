// Doble en memoria de la API REST de Supabase (PostgREST): solo lo que usan las pruebas.
import http from 'node:http'
import { randomUUID } from 'node:crypto'

const defaults = {
  plid_v27_auth_requests: () => ({ id: randomUUID(), status: 'pending', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 300_000).toISOString() }),
  plid_v27_oauth_codes: () => ({ consumed_at: null }),
  plid_v27_sessions: () => ({ revoked_at: null }),
}

function matches(row, params) {
  return [...params].every(([column, filter]) => {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(column)) return true
    const [operator, ...rest] = filter.split('.')
    const value = rest.join('.')
    if (operator === 'eq') return String(row[column]) === value
    if (operator === 'is') return value === 'null' ? row[column] == null : String(row[column]) === value
    if (operator === 'gt') return String(row[column]) > value
    if (operator === 'gte') return row[column] != null && String(row[column]) >= value
    if (operator === 'lt') return row[column] != null && String(row[column]) < value
    if (operator === 'in') return value.slice(1, -1).split(',').map((item) => item.replaceAll('"', '')).includes(String(row[column]))
    throw new Error(`Filtro no soportado: ${filter}`)
  })
}

export async function startFakeSupabase() {
  const tables = {}
  const server = http.createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const url = new URL(req.url, 'http://fake')
    const name = url.pathname.split('/').pop()
    const rows = (tables[name] ||= [])
    const body = raw ? JSON.parse(raw) : null
    let result
    const fail = (status, code, message) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ code, message })) }
    if (url.pathname.endsWith('/rpc/plid_v27_cast_ballot')) {
      const election = tables.plid_v27_elections.find((row) => row.id === body.p_election)
      if (election.status !== 'open' || Date.parse(election.closes_at) <= Date.now()) return fail(400, 'P0001', 'ELECTION_CLOSED')
      const participation = (tables.plid_v27_election_participation ||= [])
      if (participation.some((row) => row.election_id === body.p_election && row.user_id === body.p_user)) return fail(409, '23505', 'duplicate key')
      participation.push({ election_id: body.p_election, user_id: body.p_user, receipt: body.p_receipt })
      const nominal = election.category === 'junta'
      ;(tables.plid_v27_election_ballots ||= []).push({ id: randomUUID(), election_id: body.p_election, choice: body.p_choice, voter_name: nominal ? body.p_voter_name : null, voter_role: nominal ? body.p_voter_role : null })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({ receipt: body.p_receipt }))
    }
    if (req.method === 'POST') {
      const keys = url.searchParams.get('on_conflict')?.split(',')
      result = []
      for (const input of [body].flat()) {
        const existing = keys && rows.find((row) => keys.every((key) => String(row[key]) === String(input[key])))
        if (existing) {
          if (!String(req.headers.prefer).includes('ignore-duplicates')) result.push(Object.assign(existing, input))
          continue
        }
        if (name === 'plid_v27_identity_documents' && rows.some((row) => row.document_hash === input.document_hash)) return fail(409, '23505', 'duplicate key')
        const row = { ...(defaults[name]?.() || { id: randomUUID() }), ...input }
        rows.push(row)
        result.push(row)
      }
    } else {
      result = rows.filter((row) => matches(row, url.searchParams))
      if (req.method === 'PATCH') result.forEach((row) => Object.assign(row, body))
      if (req.method === 'DELETE') result.forEach((row) => rows.splice(rows.indexOf(row), 1))
    }
    const order = url.searchParams.get('order')
    if (order && req.method === 'GET') {
      const columns = order.split(',').map((item) => item.split('.')[0])
      result = [...result].sort((a, b) => columns.reduce((found, c) => found || (a[c] > b[c]) - (a[c] < b[c]), 0))
    }
    const offset = Number(url.searchParams.get('offset')) || 0
    const limit = Number(url.searchParams.get('limit'))
    if (offset || limit) result = result.slice(offset, limit ? offset + limit : undefined)
    // Como PostgREST, devuelve solo las columnas pedidas (sin relaciones anidadas).
    const select = url.searchParams.get('select')
    if (select && select !== '*' && !/[(:]/.test(select)) result = result.map((row) => Object.fromEntries(select.split(',').filter((column) => column in row).map((column) => [column, row[column]])))
    const single = String(req.headers.accept).includes('vnd.pgrst.object')
    if (single && result.length !== 1) {
      res.writeHead(406, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({ code: 'PGRST116', details: `The result contains ${result.length} rows`, message: 'no single row' }))
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(single ? result[0] : result))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { tables, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }
}
