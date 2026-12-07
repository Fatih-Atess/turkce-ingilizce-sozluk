import { MsalProvider } from '@azure/msal-react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { initAuth, msal } from './auth';
import './index.css';

// MSAL must finish starting (and process a returning login redirect) before
// React renders, otherwise the app briefly thinks nobody is signed in.
initAuth().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <MsalProvider instance={msal}>
        <App />
      </MsalProvider>
    </StrictMode>,
  );
});
