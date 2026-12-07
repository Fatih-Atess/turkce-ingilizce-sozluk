// Everything that talks to the backend lives here, so components stay simple.
// VITE_API_URL is baked into the build: http://localhost:8080 on your laptop,
// the Container App's https address in Azure (set by the deploy workflow).
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';

export type Direction = 'tr-en' | 'en-tr';

export interface SearchResult {
  id: number;
  headword: string;
  partOfSpeech: string | null;
  translations: string | null;
}

export interface Favorite extends SearchResult {
  lang: 'tr' | 'en';
  addedAt: string;
}

// Public: no token needed
export async function search(q: string, dir: Direction, signal?: AbortSignal): Promise<SearchResult[]> {
  const res = await fetch(`${API_URL}/api/search?q=${encodeURIComponent(q)}&dir=${dir}`, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  return (await res.json()).results;
}

// Protected: every call sends "Authorization: Bearer <access token>".
// The API validates that token before doing anything.
async function authed(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} failed (${res.status})`);
  return res;
}

export async function listFavorites(token: string): Promise<Favorite[]> {
  return (await (await authed(token, '/api/me/favorites')).json()).favorites;
}

export async function addFavorite(token: string, entryId: number): Promise<void> {
  await authed(token, '/api/me/favorites', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entryId }),
  });
}

export async function removeFavorite(token: string, entryId: number): Promise<void> {
  await authed(token, `/api/me/favorites/${entryId}`, { method: 'DELETE' });
}
