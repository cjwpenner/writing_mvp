import 'prosemirror-view/style/prosemirror.css';  // ProseMirror base styles
import './index.css';                              // your global styles (optional)
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
