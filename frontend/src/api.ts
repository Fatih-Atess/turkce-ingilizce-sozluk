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

// ---------- Lesson 7: who am I + word-list imports ----------
export interface Me {
  oid: string;
  name: string | null;
  roles: string[]; // app roles from the access token, e.g. ["Contributor"]
}

export async function getMe(token: string): Promise<Me> {
  return (await authed(token, '/api/me')).json();
}

export interface ImportRow {
  id: number;
  status: 'pending' | 'processing' | 'done' | 'failed';
  rowsOk: number | null;
  rowsFailed: number | null;
  createdAt: string;
}

// Upload in two steps:
//  1. ask OUR API for permission -> it returns a pre-signed S3 URL (5 min)
//  2. PUT the file straight to the private S3 bucket in AWS with that URL.
// The file never passes through the API, and the browser never has AWS keys.
export async function uploadWordList(token: string, file: File): Promise<number> {
  const { importId, uploadUrl } = await (await authed(token, '/api/imports', { method: 'POST' })).json();
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/csv' }, // must match what the URL was signed for
    body: file,
  });
  if (!res.ok) throw new Error(`Upload to S3 failed (${res.status})`);
  return importId;
}

export async function getImport(token: string, id: number): Promise<ImportRow> {
  return (await authed(token, `/api/imports/${id}`)).json();
}

export async function listImports(token: string): Promise<ImportRow[]> {
  return (await (await authed(token, '/api/imports')).json()).imports;
}
