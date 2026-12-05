import { useEffect, useState } from 'react';
import { search, type Direction, type SearchResult } from './api';

type Status = 'idle' | 'loading' | 'done' | 'error';

export default function App() {
  const [query, setQuery] = useState('');
  const [dir, setDir] = useState<Direction>('tr-en');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [status, setStatus] = useState<Status>('idle');

  // Search while typing, but wait 250 ms after the last key press ("debounce")
  // so we send one request per pause, not one per letter. AbortController
  // cancels an older request if a newer one starts, so results never arrive
  // out of order.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setStatus('idle');
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        setResults(await search(q, dir, controller.signal));
        setStatus('done');
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, dir]);

  const from = dir === 'tr-en' ? 'Türkçe' : 'English';
  const to = dir === 'tr-en' ? 'English' : 'Türkçe';

  return (
    <div className="page">
      <header className="masthead">
        <h1>Sözlük</h1>
        <p className="tagline">Türkçe ↔ English dictionary</p>
      </header>

      <main>
        <div className="searchbar">
          <button
            className="direction"
            onClick={() => setDir(dir === 'tr-en' ? 'en-tr' : 'tr-en')}
            aria-label="Switch translation direction"
          >
            {from} <span aria-hidden="true">→</span> {to}
          </button>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dir === 'tr-en' ? 'Bir kelime yazın… (ör. sogan)' : 'Type a word… (e.g. student)'}
            autoFocus
            aria-label="Search word"
          />
        </div>

        {status === 'error' && <p className="message error">The dictionary is not reachable right now. Try again in a moment.</p>}
        {status === 'done' && results.length === 0 && <p className="message">No words start with “{query.trim()}”.</p>}

        <ol className="results" aria-busy={status === 'loading'}>
          {results.map((r) => (
            <li key={r.id}>
              <div className="headword">
                {r.headword}
                {r.partOfSpeech && <span className="pos">{r.partOfSpeech}</span>}
              </div>
              <div className="translations">{r.translations ?? '—'}</div>
            </li>
          ))}
        </ol>
      </main>

      <footer>Multi-cloud term project · Azure + AWS</footer>
    </div>
  );
}
