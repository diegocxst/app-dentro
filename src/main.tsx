import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './index.css'
import { lockAppZoom, watchInstall } from './lib/install'

const root = document.getElementById('root')
if (!root) throw new Error('No se encontró #root')

// Antes de pintar: el navegador ofrece la instalación una sola vez, al cargar.
watchInstall()
lockAppZoom()

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
