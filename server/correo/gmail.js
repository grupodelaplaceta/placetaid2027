// Envío por Gmail API con el buzón de la plataforma (permiso gmail.send). Sin dependencias.
export function configuracion(env = process.env) {
  const c = { buzon: env.CORREO_BUZON, clientId: env.CORREO_GOOGLE_CLIENT_ID, clientSecret: env.CORREO_GOOGLE_CLIENT_SECRET, refreshToken: env.CORREO_GOOGLE_REFRESH_TOKEN, remitente: env.CORREO_REMITENTE || 'PlacetaID', responderA: env.CORREO_RESPONDER_A || 'innovacion@laplaceta.org' }
  return c.buzon && c.clientId && c.clientSecret && c.refreshToken ? c : null
}

const unaLinea = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim()
const b64 = (v) => Buffer.from(v, 'utf8').toString('base64')
const cabecera = (v) => (/^[\x20-\x7e]*$/.test(unaLinea(v)) ? unaLinea(v) : `=?UTF-8?B?${b64(unaLinea(v))}?=`)
const bloque = (v) => b64(v).replace(/.{76}/g, '$&\r\n')

export function mensaje(c, { para, asunto, texto, html, responderA }) {
  const limite = `plid-${Date.now().toString(36)}`
  const parte = (tipo, cuerpo) => `--${limite}\r\nContent-Type: ${tipo}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${bloque(cuerpo)}\r\n`
  return [
    `From: ${cabecera(c.remitente)} <${unaLinea(c.buzon)}>`, `To: <${unaLinea(para)}>`, `Reply-To: ${unaLinea(responderA || c.responderA)}`,
    `Subject: ${cabecera(asunto)}`, 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${limite}"`, '',
    `${parte('text/plain', texto)}${parte('text/html', html)}--${limite}--`,
  ].join('\r\n')
}

/** Devuelve { ok } o { ok:false, motivo:'cupo'|'reintentar'|'rechazado', detalle }. */
export async function enviar(c, correo, pedir = fetch) {
  try {
    const t = await pedir('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(8000), body: new URLSearchParams({ grant_type: 'refresh_token', client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken }) })
    const token = await t.json().catch(() => ({}))
    if (!t.ok || !token.access_token) return { ok: false, motivo: 'reintentar', detalle: `OAuth ${token.error || t.status}` }
    const r = await pedir('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: Buffer.from(mensaje(c, correo)).toString('base64url') }) })
    if (r.ok) return { ok: true }
    const error = await r.json().catch(() => ({}))
    const detalle = `Gmail ${r.status} ${error.error?.errors?.[0]?.reason || error.error?.status || ''}`.trim()
    if (r.status === 429 || /limitExceeded|RateLimit|quota|RESOURCE_EXHAUSTED/i.test(detalle)) return { ok: false, motivo: 'cupo', detalle }
    return { ok: false, motivo: r.status >= 500 || r.status === 401 ? 'reintentar' : 'rechazado', detalle }
  } catch (error) {
    return { ok: false, motivo: 'reintentar', detalle: error.name }
  }
}
