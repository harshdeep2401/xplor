import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import Toaster from './components/toast/Toaster'
import { initErrorReporting } from './services/errorReporting'
import './styles/global.css'

// Off unless VITE_SENTRY_DSN is set; loads the SDK in the background.
void initErrorReporting()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    <Toaster />
  </React.StrictMode>,
)
// vite reload trigger
