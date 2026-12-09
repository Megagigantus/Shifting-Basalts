import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../index.css'
import { SoundBoard } from './SoundBoard'

if (!import.meta.env.DEV) throw new Error('The sound board page is dev only')

const container = document.getElementById('root')
if (!container) {
  throw new Error('Missing #root container')
}

createRoot(container).render(
  <StrictMode>
    <SoundBoard />
  </StrictMode>,
)
