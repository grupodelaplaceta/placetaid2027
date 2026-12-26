// Asunto «[PlacetaID] Tipo · referencia», texto plano y HTML. Sin datos sensibles: se enlaza a PlacetaID.
const escapar = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export const ORIGEN = () => process.env.PLACETAID_V27_PUBLIC_URL || 'https://placetaid-web-plan2027.vercel.app'

export function plantilla({ tipo, referencia = '', titulo, parrafos, codigo = null, enlace = null }) {
  const pie = 'Seas como seas, todos somos La Placeta. Grupo de La Placeta · laplaceta.org'
  const texto = [titulo, ...parrafos, codigo, enlace && `${enlace.texto}: ${enlace.url}`, pie].filter(Boolean).join('\n\n')
  const html = `<!doctype html><body style="margin:0;background:#f8f7fd;font-family:Arial,sans-serif;color:#1c005f"><div style="max-width:480px;margin:0 auto;padding:32px 24px"><div style="background:#fff;border:1px solid #e4dffa;border-radius:20px;padding:28px"><h1 style="font-size:22px;margin:0 0 14px">${escapar(titulo)}</h1>${parrafos.map((p) => `<p style="font-size:15px;line-height:1.5;color:#554d7d">${escapar(p)}</p>`).join('')}${codigo ? `<p style="font-size:34px;font-weight:bold;letter-spacing:8px;text-align:center;margin:22px 0">${escapar(codigo)}</p>` : ''}${enlace ? `<p><a href="${escapar(enlace.url)}" style="display:inline-block;background:#1c005f;color:#fff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:99px">${escapar(enlace.texto)}</a></p>` : ''}</div><p style="font-size:12px;color:#8a84a8;text-align:center">${pie}</p></div></body>`
  return { asunto: `[PlacetaID] ${tipo}${referencia ? ` · ${referencia}` : ''}`, texto, html }
}
