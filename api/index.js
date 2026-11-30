// Punto de entrada serverless en Vercel: un único proxy delante.
import { createApp } from '../server/app.js'

export default createApp({ trustProxy: 1 })
