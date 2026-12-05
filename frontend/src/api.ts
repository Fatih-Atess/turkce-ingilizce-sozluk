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

export async function search(q: string, dir: Direction, signal?: AbortSignal): Promise<SearchResult[]> {
  const url = `${API_URL}/api/search?q=${encodeURIComponent(q)}&dir=${dir}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const body = await res.json();
  return body.results;
}
