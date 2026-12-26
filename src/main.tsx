import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fredoka'
import '@fontsource-variable/sora'
import '@fontsource-variable/plus-jakarta-sans'
import App from './App.tsx'
import './styles/base.css'
import './styles/admin.css'
import './styles/public.css'
import './styles/gateway.css'
import './styles/votes.css'
import './styles/wallet.css'
import './styles/app.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
