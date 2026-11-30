import express from 'express'
import { api } from './api.js'

/**
 * Aplicación Express compartida por Vercel (`api/index.js`), el servidor propio
 * (`server/index.js`) y las pruebas.
 *
 * `trustProxy` debe reflejar cuántos proxies hay delante. Sin él, detrás de un
 * proxy todos los visitantes comparten los mismos límites de intentos.
 */
export function createApp({ trustProxy = false } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', trustProxy)
  app.use('/api/admin/apps/:id/logo', express.json({ limit: '1400kb' }))
  app.use('/api/admin/users/:id/photo', express.json({ limit: '260kb' }))
  app.use(express.json({ limit: '48kb' }))
  app.use('/api', api)
  return app
}
