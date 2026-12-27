import React from 'react'
import ReactDOM from 'react-dom/client'
import './monaco-setup'
import './fonts'
import { applyTheme } from './theme'
import App from './App'

applyTheme() // the saved colour theme, before the first screen draws

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
