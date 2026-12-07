/// <reference types="vite/client" />

// Build-time settings (set in frontend/.env.local or by the deploy workflow)
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_ENTRA_TENANT_ID: string;
  readonly VITE_ENTRA_CLIENT_ID: string;
  readonly VITE_API_SCOPE: string;
}
