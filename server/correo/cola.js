// Cola común de correo. Nada llama a Gmail directamente: se apunta aquí y sale respetando el plan.
// Para otra plataforma basta copiar esta carpeta y la migración, y pasarle su cliente de Supabase.
import { configuracion, enviar as enviarGmail } from './gmail.js'
import { cabe, cifrasDelDia, diaAnterior, diaMadrid, topeDe, TOPE_CODIGOS } from './limites.js'

export const LOTE = 40
const SIN_DATOS = { destinatario: null, texto: null, html: null } // enviado o descartado: fuera los datos personales

export function crearCola(db, { env = process.env, enviar = enviarGmail, pausa = 600, ahora = () => new Date() } = {}) {
  const filas = async (consulta) => { const { data, error } = await consulta; if (error) throw error; return data || [] }
  const tabla = () => db.from('correo_cola')
  const hace = (ms) => new Date(ahora().getTime() - ms).toISOString()
  const estado = async () => (await filas(db.from('correo_estado').select('*').eq('id', 'envio')))[0] || null
  const guardarEstado = async (datos) => filas(db.from('correo_estado').upsert({ id: 'envio', ...datos }, { onConflict: 'id' }))
  const tope = (e) => topeDe(e?.inicio, ahora(), env.CORREO_TOPE)
  const ultimas24 = () => filas(tabla().select('id,codigo_alta').eq('estado', 'enviado').gte('enviado_en', hace(864e5)).limit(1000))

  /** `tipo` va en el asunto; `prioridad` 0 a 3. P0 intenta salir en el acto: un código no puede esperar al siguiente lote. */
  async function poner({ para, prioridad, asunto, texto, html, responderA = null, codigoAlta = false, caducaEn = null }) {
    if (!configuracion(env)) return { puesto: false, enviado: false, motivo: 'MAIL_NOT_CONFIGURED' }
    if (![0, 1, 2, 3].includes(prioridad) || !para) throw new Error('Correo no válido')
    const [fila] = await filas(tabla().insert({ prioridad, destinatario: para, asunto, texto, html, responder_a: responderA, codigo_alta: codigoAlta, caduca_en: caducaEn, estado: 'cola', intentos: 0, creado_en: ahora().toISOString() }).select('*'))
    const enviado = prioridad === 0 ? (await procesar({ solo: fila.id })).enviados === 1 : false
    return { puesto: true, enviado }
  }

  async function procesar({ solo = null, maximo = LOTE, limiteMs = 45_000 } = {}) {
    const config = configuracion(env)
    const resultado = { enviados: 0, aplazados: 0 }
    if (!config) return resultado
    const empezado = Date.now()
    const e = await estado()
    if (e?.bloqueado_hasta && Date.parse(e.bloqueado_hasta) > ahora().getTime()) return resultado

    // Un envío que se quedó a medias no se repite: podría haber salido.
    await filas(tabla().update({ estado: 'fallido', error: 'Interrumpido', ...SIN_DATOS }).eq('estado', 'enviando').lt('tomado_en', hace(600_000)))
    await filas(tabla().update({ estado: 'caducado', ...SIN_DATOS }).eq('estado', 'cola').lt('caduca_en', ahora().toISOString()))

    let consulta = tabla().select('*').eq('estado', 'cola')
    consulta = solo ? consulta.eq('id', solo) : consulta.order('prioridad').order('creado_en').limit(maximo)
    const pendientes = await filas(consulta)
    const recientes = await ultimas24()
    let enviados = recientes.length
    let codigos = recientes.filter((f) => f.codigo_alta).length
    const limite = tope(e)

    for (const fila of pendientes) {
      if (Date.now() - empezado > limiteMs) break
      if (!cabe(fila.prioridad, enviados, limite) || (fila.codigo_alta && codigos >= TOPE_CODIGOS)) { resultado.aplazados += 1; continue }
      // Se reserva la fila: si otro proceso la tomó antes, no devuelve nada.
      const tomada = await filas(tabla().update({ estado: 'enviando', tomado_en: ahora().toISOString() }).eq('id', fila.id).eq('estado', 'cola').select('id'))
      if (!tomada.length) continue
      if (resultado.enviados && pausa) await new Promise((ok) => setTimeout(ok, pausa))
      const envio = await enviar(config, { para: fila.destinatario, asunto: fila.asunto, texto: fila.texto, html: fila.html, responderA: fila.responder_a })
      if (envio.ok) {
        await filas(tabla().update({ estado: 'enviado', enviado_en: ahora().toISOString(), error: null, ...SIN_DATOS }).eq('id', fila.id))
        if (!e?.inicio && !resultado.enviados) await guardarEstado({ inicio: ahora().toISOString() })
        resultado.enviados += 1; enviados += 1; if (fila.codigo_alta) codigos += 1
      } else if (envio.motivo === 'cupo') {
        await filas(tabla().update({ estado: 'cola', error: envio.detalle }).eq('id', fila.id))
        await guardarEstado({ bloqueado_hasta: new Date(ahora().getTime() + 6 * 3600_000).toISOString() })
        await filas(db.from('correo_bloqueos').insert({ creado_en: ahora().toISOString() }))
        break
      } else {
        const intentos = fila.intentos + 1
        const agotado = envio.motivo === 'rechazado' || intentos >= 5
        await filas(tabla().update({ estado: agotado ? 'fallido' : 'cola', intentos, error: envio.detalle, ...(agotado ? SIN_DATOS : {}) }).eq('id', fila.id))
        console.error('[Correo]', envio.detalle)
        break
      }
    }
    return resultado
  }

  /** Envía a SILP las cifras del día anterior, una vez al día a partir de las 00:05 de Madrid. */
  async function resumenDiario(pedir = fetch) {
    if (!env.SILP_CORREO_TOKEN) return { enviado: false }
    const t = ahora()
    const hora = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t)
    const dia = diaAnterior(diaMadrid(t))
    const e = await estado()
    if (hora < '00:05' || e?.ultimo_resumen === dia) return { enviado: false }
    const margen = new Date(Date.parse(`${diaAnterior(dia)}T00:00:00Z`) - 864e5).toISOString()
    const envios = []
    for (let i = 0; ; i += 1000) {
      const parte = await filas(tabla().select('prioridad,codigo_alta,enviado_en').eq('estado', 'enviado').gte('enviado_en', margen).order('enviado_en').range(i, i + 999))
      envios.push(...parte)
      if (parte.length < 1000) break
    }
    const delDia = (lista, campo) => lista.filter((f) => diaMadrid(new Date(f[campo])) === dia).length
    const cifras = cifrasDelDia(dia, envios, {
      tope: tope(e),
      enCola: (await filas(tabla().select('id').eq('estado', 'cola').limit(1000))).length,
      fallidos: delDia(await filas(tabla().select('creado_en').eq('estado', 'fallido').gte('creado_en', margen).limit(1000)), 'creado_en'),
      bloqueos: delDia(await filas(db.from('correo_bloqueos').select('creado_en').gte('creado_en', margen).limit(1000)), 'creado_en'),
    })
    const r = await pedir(`${env.SILP_CORREO_URL || 'https://silp-pi.vercel.app'}/api/correo/registro`, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${env.SILP_CORREO_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ dia, ...cifras }) })
    if (!r.ok) { console.error('[Correo] SILP no aceptó el resumen:', r.status); return { enviado: false } }
    await guardarEstado({ ultimo_resumen: dia })
    return { enviado: true, dia, cifras }
  }

  return { poner, procesar, resumenDiario }
}
