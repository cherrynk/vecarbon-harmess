import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { EmbedApp } from './views/EmbedApp'
import './styles.css'

sessionStorage.setItem('vecarbon-booted', '1')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <EmbedApp />
  </StrictMode>,
)
