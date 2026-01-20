import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { LoggingProvider } from './context/LoggingContext';
import { InterventionProvider } from './context/InterventionContext';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LoggingProvider>
      <InterventionProvider>
        <App />
      </InterventionProvider>
    </LoggingProvider>
  </React.StrictMode>,
)

