// Versiones de la app móvil. Se gobiernan en SILP (Innovación > Control de aplicaciones).
// Si SILP no responde se usa lo último conocido; sin nada conocido no se bloquea a nadie.
const TTL_MS = 60_000
const NONE = { version_minima: 0, version_ultima: 0, url: '', mensaje: '' }
// Mínimo fijo de este servidor: las compilaciones anteriores llevaban la roseta equivocada en el icono.
// SILP puede subirlo, nunca bajarlo. Las pruebas lo anulan con PLACETAID_V27_APP_MINIMUM=0.
const FLOOR = 270011
const FLOOR_MESSAGE = 'Hay que actualizar la app. Desinstala esta versión e instala la nueva.'
const DOWNLOAD = 'https://github.com/grupodelaplaceta/placetaid2027/actions/workflows/android.yml'
let cache = { at: 0, value: NONE, origin: null }

export async function appControl() {
  const published = await publishedControl()
  const floor = Number(process.env.PLACETAID_V27_APP_MINIMUM ?? FLOOR) || 0
  if (published.version_minima >= floor) return published
  return {
    version_minima: floor, version_ultima: Math.max(floor, published.version_ultima),
    url: published.url || DOWNLOAD, mensaje: FLOOR_MESSAGE,
  }
}

async function publishedControl() {
  const origin = (process.env.PLACETAID_V27_SILP_URL ?? 'https://silp-pi.vercel.app').replace(/\/+$/, '')
  if (!origin) return NONE
  if (cache.origin === origin && Date.now() - cache.at < TTL_MS) return cache.value
  const known = cache.origin === origin ? cache.value : NONE
  try {
    const response = await fetch(`${origin}/api/apps/version?app=placetaid`, { signal: AbortSignal.timeout(3000) })
    if (!response.ok) throw new Error(String(response.status))
    const body = await response.json()
    const version = (value) => Number.isInteger(value) && value > 0 ? value : 0
    cache = { at: Date.now(), origin, value: {
      version_minima: version(body.version_minima), version_ultima: version(body.version_ultima),
      url: /^https:\/\//.test(body.url) ? body.url : '', mensaje: String(body.mensaje || '').slice(0, 500),
    } }
  } catch {
    cache = { at: Date.now(), origin, value: known }
  }
  return cache.value
}

/** Rechaza las peticiones de una versión bloqueada, aunque su pantalla de aviso no se haya enseñado. */
export async function blockOldApp(req, res, next) {
  const { version_minima: minimum, mensaje } = await appControl()
  if (minimum && !(Number(req.get('x-app-version')) >= minimum)) {
    return res.status(426).json({ error: 'UPDATE_REQUIRED', message: mensaje || 'Actualiza la app para continuar.' })
  }
  next()
}
