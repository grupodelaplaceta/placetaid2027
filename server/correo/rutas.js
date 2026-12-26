// Lo llama un reloj cada 15 minutos (ver docs/CORREO.md): envía el lote y, una vez al día, el resumen a SILP.
import { Router } from 'express'
import { secureEquals } from '../security.js'
import { cola } from './index.js'

export function createMailRoutes() {
  const router = Router()
  router.all('/correo/procesar', async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const secreto = process.env.CORREO_CRON_SECRET
    const dado = String(req.get('authorization') || '').replace(/^Bearer /, '')
    if (!secreto || !dado || !secureEquals(dado, secreto)) return res.status(401).json({ error: 'UNAUTHORIZED' })
    try {
      const resumen = await cola.resumenDiario().catch((error) => { console.error('[Correo] Resumen:', error.message); return { enviado: false } })
      res.json({ ...(await cola.procesar({ limiteMs: 40_000 })), resumen: resumen.enviado })
    } catch (error) {
      console.error('[Correo]', error.message)
      res.status(500).json({ error: 'MAIL_QUEUE_FAILED' })
    }
  })
  return router
}
