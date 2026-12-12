// Microsoft Entra ID sign-in with MSAL (Microsoft Authentication Library).
// These three values are PUBLIC identifiers, baked in at build time; the
// security comes from Entra checking the redirect address, not from secrecy.
import {
  EventType,
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AuthenticationResult,
  type IPublicClientApplication,
} from '@azure/msal-browser';
import { track } from './analytics';

const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID;
const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID;
export const apiScope: string = import.meta.env.VITE_API_SCOPE; // api://<api-client-id>/access_as_user

export const msal = new PublicClientApplication({
  auth: {
    clientId, // the SPA app registration ("sozluk-web")
    authority: `https://login.microsoftonline.com/${tenantId}`, // only OUR tenant's users
    redirectUri: window.location.origin + '/', // must match the app registration exactly
  },
  // sessionStorage: tokens are forgotten when the tab closes (safer than localStorage)
  cache: { cacheLocation: 'sessionStorage' },
});

// Remember who signed in, so later token requests know which account to use
export async function initAuth(): Promise<void> {
  await msal.initialize();
  const accounts = msal.getAllAccounts();
  if (accounts.length > 0) msal.setActiveAccount(accounts[0]);
  msal.addEventCallback((event) => {
    if (event.eventType === EventType.LOGIN_SUCCESS && event.payload) {
      msal.setActiveAccount((event.payload as AuthenticationResult).account);
      track('login', { method: 'Microsoft Entra ID' }); // GA4 recommended event name
    }
  });
}

// Sign-in sends the browser to Microsoft's login page and back. We ask for
// the API scope right away so the first API call needs no extra step.
export function signIn(instance: IPublicClientApplication) {
  return instance.loginRedirect({ scopes: [apiScope] });
}

export function signOut(instance: IPublicClientApplication) {
  return instance.logoutRedirect({ postLogoutRedirectUri: window.location.origin + '/' });
}

// Gets an access token for OUR API. Silent first (from cache, or renewed in
// the background); if Entra needs the user again, fall back to a redirect.
export async function getApiToken(instance: IPublicClientApplication): Promise<string> {
  const account = instance.getActiveAccount();
  if (!account) throw new Error('Not signed in');
  try {
    const result = await instance.acquireTokenSilent({ scopes: [apiScope], account });
    return result.accessToken;
  } catch (err) {
    if (err instanceof InteractionRequiredAuthError) {
      await instance.acquireTokenRedirect({ scopes: [apiScope], account });
    }
    throw err;
  }
}
