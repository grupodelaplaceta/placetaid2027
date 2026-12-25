import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { createHmac, randomBytes } from 'node:crypto'
import { supabase } from './supabase.js'
import { CATEGORIES, eligibleCategories } from './categories.js'
import { pushElection } from './push.js'

const PAGE = 1000
const UUID_LIKE = /^[\w-]{1,64}$/

/** Lee todas las filas: Supabase limita cada respuesta a 1000. */
async function selectAll(build) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

export const effectiveStatus = (row, now = Date.now()) => row.status === 'open' && Date.parse(row.closes_at) <= now ? 'closed' : row.status

export function ballotChoices(row) {
  const blank = { id: 'blanco', label: 'Voto en blanco' }
  if (row.kind === 'consulta') return [{ id: 'si', label: 'Sí' }, { id: 'no', label: 'No' }, blank]
  return [...row.proposals.map((item) => ({ id: item.id, label: item.text })), blank]
}

/** Huella del contenido oficial: cambia si se altera cualquier dato de la papeleta. */
function verificationCode(row) {
  const content = JSON.stringify([row.number, row.category, row.kind, row.title, row.description,
    row.proposals.map((item) => [item.id, item.text, item.proposer, item.role]), new Date(row.closes_at).toISOString()])
  return createHmac('sha256', process.env.PLID27_SESSION_SECRET || '').update(`election:${content}`).digest('hex').slice(0, 12).toUpperCase()
}

function mapElection(row) {
  return {
    id: row.id, number: row.number, category: row.category, categoryLabel: CATEGORIES[row.category].label,
    nominal: row.category === 'junta', kind: row.kind, title: row.title, description: row.description,
    proposals: row.proposals, choices: ballotChoices(row), status: effectiveStatus(row),
    openedAt: row.opened_at, closesAt: row.closes_at, closedAt: row.closed_at, census: row.census,
    verificationCode: row.verification_code,
  }
}

/** Escrutinio. Solo debe llamarse con la votación cerrada. */
async function scrutiny(row) {
  const ballots = await selectAll(() => supabase.from('plid_v27_election_ballots').select('choice,voter_name,voter_role').eq('election_id', row.id))
  const choices = ballotChoices(row)
  const totals = choices.map((choice) => ({ ...choice, votes: ballots.filter((item) => item.choice === choice.id).length }))
  return {
    voters: ballots.length,
    totals,
    ...(row.category === 'junta' ? {
      nominal: ballots.map((item) => ({ name: item.voter_name, role: item.voter_role, choice: choices.find((choice) => choice.id === item.choice)?.label || item.choice }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es')),
    } : {}),
  }
}

function parseElection(body) {
  const category = String(body.category || '')
  const kind = String(body.kind || '')
  const title = String(body.title || '').trim()
  const description = String(body.description || '').trim()
  const closesAt = Date.parse(body.closesAt)
  const input = Array.isArray(body.proposals) ? body.proposals : []
  const proposals = input.map((item, index) => ({
    id: `p${index + 1}`,
    text: String(item?.text || '').trim(),
    proposer: String(item?.proposer || '').trim(),
    role: String(item?.role || '').trim(),
  }))
  if (!Object.hasOwn(CATEGORIES, category)) return { error: 'Elige una categoría válida.' }
  if (!['candidaturas', 'consulta'].includes(kind)) return { error: 'Elige el tipo de votación.' }
  if (!title || title.length > 160 || description.length > 1000) return { error: 'El título es obligatorio (160 caracteres) y la descripción admite 1000.' }
  if (!Number.isFinite(closesAt) || closesAt <= Date.now()) return { error: 'La fecha de cierre debe ser futura.' }
  if (kind === 'consulta' ? proposals.length !== 1 : proposals.length < 2 || proposals.length > 12) return { error: 'Una consulta lleva una propuesta; las candidaturas, entre 2 y 12.' }
  if (proposals.some((item) => !item.text || !item.proposer || item.text.length > 160 || item.proposer.length > 120 || item.role.length > 120)) return { error: 'Cada propuesta necesita texto y quién la propone.' }
  return { row: { category, kind, title, description, proposals, closes_at: new Date(closesAt).toISOString() } }
}

export function createElectionRoutes({ requireAdmin, requireUserSession, handleDbError, fail, calculateAge, userStatus }) {
  const router = Router()
  const limiter = (limit) => rateLimit({ windowMs: 10 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false })
  const voteLimiter = limiter(60)
  const verifyLimiter = limiter(60)
  const route = (handler) => async (req, res) => { try { await handler(req, res) } catch (error) { handleDbError(res, error) } }

  async function findElection(res, id) {
    if (!UUID_LIKE.test(id)) { fail(res, 404, 'ELECTION_NOT_FOUND', 'No se encontró la votación.'); return null }
    const { data, error } = await supabase.from('plid_v27_elections').select('*').eq('id', id).maybeSingle()
    if (error) throw error
    if (!data) fail(res, 404, 'ELECTION_NOT_FOUND', 'No se encontró la votación.')
    return data
  }

  async function voterFor(userId) {
    const [{ data: user, error }, { data: controls, error: controlsError }] = await Promise.all([
      supabase.from('solicitantes').select('id,alias,nombre_real,fecha_nacimiento,edad,rol,estado,lista_negra').eq('id', userId).maybeSingle(),
      supabase.from('plid_v27_user_security').select('status').eq('user_id', userId).maybeSingle(),
    ])
    if (error) throw error
    if (controlsError) throw controlsError
    const active = Boolean(user) && userStatus(user, controls) === 'active'
    const age = user ? calculateAge(user) : null
    return { user, age, active, categories: active ? eligibleCategories(user, age) : [] }
  }

  async function censusFor(category) {
    const [users, controls] = await Promise.all([
      selectAll(() => supabase.from('solicitantes').select('id,fecha_nacimiento,edad,rol,estado,lista_negra').order('id')),
      selectAll(() => supabase.from('plid_v27_user_security').select('user_id,status').order('user_id')),
    ])
    const byId = new Map(controls.map((item) => [item.user_id, item]))
    return users.filter((user) => userStatus(user, byId.get(user.id)) === 'active' && CATEGORIES[category].allows(user, calculateAge(user))).length
  }

  // ── Elector ──
  router.get('/public/elections', requireUserSession, route(async (req, res) => {
    const voter = await voterFor(req.userId)
    const [elections, mine] = await Promise.all([
      selectAll(() => supabase.from('plid_v27_elections').select('*').order('closes_at')),
      selectAll(() => supabase.from('plid_v27_election_participation').select('election_id,receipt').eq('user_id', req.userId)),
    ])
    const receipts = new Map(mine.map((item) => [item.election_id, item.receipt]))
    res.json({
      voter: { name: voter.user?.nombre_real || voter.user?.alias || '', age: voter.age, categories: voter.categories },
      categories: Object.entries(CATEGORIES).map(([id, item]) => ({ id, label: item.label, rule: item.rule, eligible: voter.categories.includes(id) })),
      elections: elections.filter((row) => row.status !== 'draft' && voter.categories.includes(row.category))
        .map((row) => ({ ...mapElection(row), receipt: receipts.get(row.id) || null })),
    })
  }))

  router.get('/public/elections/verify/:code', verifyLimiter, route(async (req, res) => {
    const code = String(req.params.code).toUpperCase().replace(/[^0-9A-F]/g, '')
    const { data, error } = code.length === 12
      ? await supabase.from('plid_v27_elections').select('*').eq('verification_code', code).maybeSingle()
      : { data: null }
    if (error) throw error
    if (!data) return fail(res, 404, 'CODE_NOT_FOUND', 'Ningún documento oficial tiene ese código.')
    res.json({ authentic: verificationCode(data) === code, election: mapElection(data) })
  }))

  router.get('/public/elections/:id', requireUserSession, route(async (req, res) => {
    const row = await findElection(res, req.params.id)
    if (!row) return
    const voter = await voterFor(req.userId)
    if (row.status === 'draft' || !voter.categories.includes(row.category)) return fail(res, 403, 'NOT_ELIGIBLE', 'No formas parte del censo de esta votación.')
    const { data: participation, error } = await supabase.from('plid_v27_election_participation').select('receipt').eq('election_id', row.id).eq('user_id', req.userId).maybeSingle()
    if (error) throw error
    res.json({ ...mapElection(row), receipt: participation?.receipt || null, ...(effectiveStatus(row) === 'closed' ? { results: await scrutiny(row) } : {}) })
  }))

  router.post('/public/elections/:id/vote', voteLimiter, requireUserSession, route(async (req, res) => {
    // Solo JSON: un formulario de otro sitio no puede enviar un voto en nombre del titular.
    if (!req.is('application/json')) return fail(res, 415, 'JSON_REQUIRED', 'Formato de petición no válido.')
    const row = await findElection(res, req.params.id)
    if (!row) return
    const voter = await voterFor(req.userId)
    if (!voter.categories.includes(row.category)) return fail(res, 403, 'NOT_ELIGIBLE', 'No formas parte del censo de esta votación.')
    if (effectiveStatus(row) !== 'open') return fail(res, 409, 'ELECTION_CLOSED', 'La urna de esta votación no está abierta.')
    const choice = String(req.body?.choice || '')
    if (!ballotChoices(row).some((item) => item.id === choice)) return fail(res, 400, 'INVALID_CHOICE', 'La papeleta elegida no es válida.')
    const receipt = randomBytes(8).toString('hex').toUpperCase()
    const nominal = row.category === 'junta'
    const { error } = await supabase.rpc('plid_v27_cast_ballot', {
      p_election: row.id, p_user: req.userId, p_receipt: receipt, p_choice: choice,
      p_voter_name: nominal ? voter.user.nombre_real || voter.user.alias : null,
      p_voter_role: nominal ? voter.user.rol : null,
    })
    if (error?.code === '23505') return fail(res, 409, 'ALREADY_VOTED', 'Ya has votado en esta votación.')
    if (error?.message?.includes('ELECTION_CLOSED')) return fail(res, 409, 'ELECTION_CLOSED', 'La urna de esta votación no está abierta.')
    if (error) throw error
    res.status(201).json({ receipt })
  }))

  // ── Administración (junta electoral) ──
  async function adminView(row) {
    const participation = await selectAll(() => supabase.from('plid_v27_election_participation').select('user_id').eq('election_id', row.id))
    return { ...mapElection(row), participation: participation.length, ...(effectiveStatus(row) === 'closed' ? { results: await scrutiny(row) } : {}) }
  }

  router.get('/admin/elections', requireAdmin, route(async (_req, res) => {
    const rows = await selectAll(() => supabase.from('plid_v27_elections').select('*').order('created_at', { ascending: false }))
    res.json(await Promise.all(rows.map(adminView)))
  }))

  router.post('/admin/elections', requireAdmin, route(async (req, res) => {
    const parsed = parseElection(req.body || {})
    if (parsed.error) return fail(res, 400, 'INVALID_ELECTION', parsed.error)
    const prefix = CATEGORIES[parsed.row.category].prefix
    const year = new Date().getFullYear()
    const existing = await selectAll(() => supabase.from('plid_v27_elections').select('number').eq('category', parsed.row.category))
    let next = Math.max(0, ...existing.map((item) => Number(item.number.split('-')[2]) || 0)) + 1
    for (let attempt = 0; attempt < 3; attempt += 1, next += 1) {
      const { data, error } = await supabase.from('plid_v27_elections')
        .insert({ ...parsed.row, status: 'draft', number: `${prefix}-${year}-${String(next).padStart(4, '0')}` }).select('*').single()
      if (error?.code === '23505') continue
      if (error) throw error
      return res.status(201).json(await adminView(data))
    }
    fail(res, 409, 'NUMBER_CONFLICT', 'No se pudo numerar la votación. Inténtalo de nuevo.')
  }))

  async function transition(req, res, from, patch, event) {
    const { data, error } = await supabase.from('plid_v27_elections').update(patch).eq('id', req.params.id).eq('status', from).select('*').maybeSingle()
    if (error) throw error
    if (!data) return fail(res, 409, 'INVALID_STATE', 'La votación ya no está en ese estado.')
    const { error: auditError } = await supabase.from('plid_v27_audit').insert({ event_type: event, details: { election: data.number } })
    if (auditError) console.error('[PlacetaID API] No se pudo auditar la votación:', auditError.message)
    res.json(await adminView(data))
  }

  router.post('/admin/elections/:id/open', requireAdmin, route(async (req, res) => {
    const row = await findElection(res, req.params.id)
    if (!row) return
    if (Date.parse(row.closes_at) <= Date.now()) return fail(res, 409, 'CLOSING_DATE_PASSED', 'La fecha de cierre ya ha pasado.')
    const census = await censusFor(row.category)
    if (!census) return fail(res, 409, 'EMPTY_CENSUS', 'No hay ninguna identidad en el censo de esta categoría.')
    await transition(req, res, 'draft', { status: 'open', opened_at: new Date().toISOString(), census, verification_code: verificationCode(row) }, 'election_opened')
    if (res.statusCode === 200) await pushElection(row.category, row.id, calculateAge)
  }))

  router.post('/admin/elections/:id/close', requireAdmin, route(async (req, res) => {
    await transition(req, res, 'open', { status: 'closed', closed_at: new Date().toISOString() }, 'election_closed')
  }))

  router.delete('/admin/elections/:id', requireAdmin, route(async (req, res) => {
    const { data, error } = await supabase.from('plid_v27_elections').delete().eq('id', req.params.id).eq('status', 'draft').select('id').maybeSingle()
    if (error) throw error
    if (!data) return fail(res, 409, 'INVALID_STATE', 'Solo se pueden eliminar borradores.')
    res.json({ ok: true })
  }))

  return router
}
