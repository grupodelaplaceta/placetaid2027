import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { securityHeaders } from './headers.js'
import { supabaseReady } from './supabase.js'

const app = createApp({ trustProxy: Number(process.env.TRUST_PROXY) || false })
const port = Number(process.env.API_PORT || 4174)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

app.use((_req, res, next) => { res.set(securityHeaders); next() })
app.use(express.static(path.join(root, 'dist')))
app.get('/{*path}', (_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')))

app.listen(port, () => {
  console.log(`PlacetaID v27 API: http://127.0.0.1:${port}`)
  console.log(`Supabase: ${supabaseReady ? 'configurado' : 'sin configurar'}`)
})
