// Reglas del plan de correo: subida gradual, tramos por prioridad y día natural de Madrid. Funciones puras.
export const TOPE_MAXIMO = 1000
export const TOPE_CODIGOS = 300

/** Buzón nuevo: 200 al día la primera semana, 500 la segunda y el tope aprobado desde la tercera. */
export function topeDe(inicio, ahora = new Date(), aprobado = TOPE_MAXIMO) {
  const maximo = Math.min(Math.max(Number(aprobado) || TOPE_MAXIMO, 1), TOPE_MAXIMO)
  const dias = inicio ? Math.floor((ahora - new Date(inicio)) / 864e5) : 0
  return Math.min(maximo, dias < 7 ? 200 : dias < 14 ? 500 : maximo)
}

/** ¿Cabe un envío de esta prioridad si ya han salido `enviados` en 24 horas? (con tope 1000: 700 / 900 / 1000) */
export function cabe(prioridad, enviados, tope) {
  const parte = prioridad === 0 ? 1 : prioridad <= 2 ? 0.9 : 0.7
  return enviados < Math.floor(tope * parte)
}

export const diaMadrid = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d)
export const diaAnterior = (dia) => new Date(Date.parse(`${dia}T12:00:00Z`) - 864e5).toISOString().slice(0, 10)

/** Cifras que pide SILP para `dia`. `filas`: envíos de ese día y del anterior. */
export function cifrasDelDia(dia, filas, { tope, enCola, fallidos, bloqueos }) {
  const enviados = filas.filter((f) => f.enviado_en).map((f) => ({ ...f, t: Date.parse(f.enviado_en) })).sort((a, b) => a.t - b.t)
  const cifras = { p0: 0, p1: 0, p2: 0, p3: 0, codigos_alta: 0, pico_24h: 0, tope_aplicado: tope, en_cola: enCola, fallidos, bloqueos, fuera_de_tramo: 0 }
  let desde = 0
  enviados.forEach((fila, i) => {
    while (enviados[desde].t <= fila.t - 864e5) desde += 1
    if (diaMadrid(new Date(fila.t)) !== dia) return
    const previos = i - desde
    cifras[`p${fila.prioridad}`] += 1
    if (fila.codigo_alta) cifras.codigos_alta += 1
    cifras.pico_24h = Math.max(cifras.pico_24h, previos + 1)
    if (!cabe(fila.prioridad, previos, tope)) cifras.fuera_de_tramo += 1
  })
  return cifras
}
