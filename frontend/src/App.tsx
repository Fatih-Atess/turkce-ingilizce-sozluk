import { useIsAuthenticated, useMsal } from '@azure/msal-react';
import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import type { Direction, Favorite, SearchResult } from './api';
import { getApiToken, signIn, signOut } from './auth';
import ImportView from './ImportView';
import { track } from './analytics';

type Status = 'idle' | 'loading' | 'done' | 'error';
type View = 'search' | 'favorites' | 'import';

export default function App() {
  const { instance, accounts } = useMsal();
  const signedIn = useIsAuthenticated();
  const userName = accounts[0]?.name ?? accounts[0]?.username;

  const [view, setView] = useState<View>('search');
  const [query, setQuery] = useState('');
  const [dir, setDir] = useState<Direction>('tr-en');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [favError, setFavError] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const isContributor = roles.includes('Contributor');

  // Search while typing, but wait 250 ms after the last key press ("debounce").
  // AbortController cancels an older request when a newer one starts.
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
        const found = await api.search(q, dir, controller.signal);
        setResults(found);
        setStatus('done');
        // GA4 custom event: what people look up and whether we had it
        track('search_word', { search_term: q, direction: dir, results: found.length });
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, dir]);

  const loadFavorites = useCallback(async () => {
    try {
      setFavorites(await api.listFavorites(await getApiToken(instance)));
      setFavError(null);
    } catch {
      setFavError('Could not load your favorites.');
    }
  }, [instance]);

  // After sign-in, fetch the user's favorites and roles once. Roles come from
  // the API (/api/me), because they are in the API's access token, not ours.
  useEffect(() => {
    if (!signedIn) {
      setFavorites([]);
      setRoles([]);
      return;
    }
    loadFavorites();
    getApiToken(instance)
      .then((t) => api.getMe(t))
      .then((me) => setRoles(me.roles))
      .catch(() => setRoles([]));
  }, [signedIn, loadFavorites, instance]);

  const favoriteIds = new Set(favorites.map((f) => f.id));

  async function toggleFavorite(entryId: number) {
    try {
      const token = await getApiToken(instance);
      if (favoriteIds.has(entryId)) {
        await api.removeFavorite(token, entryId);
        track('remove_favorite', { entry_id: entryId });
      } else {
        await api.addFavorite(token, entryId);
        track('add_favorite', { entry_id: entryId });
      }
      await loadFavorites();
    } catch {
      setFavError('Could not update favorites.');
    }
  }

  const from = dir === 'tr-en' ? 'Türkçe' : 'English';
  const to = dir === 'tr-en' ? 'English' : 'Türkçe';

  return (
    <div className="page">
      <header className="masthead">
        <div>
          <h1>Sözlük</h1>
          <p className="tagline">Türkçe ↔ English dictionary</p>
        </div>
        <div className="account">
          {signedIn ? (
            <>
              <span className="who">{userName}</span>
              <button className="link" onClick={() => signOut(instance)}>
                Sign out
              </button>
            </>
          ) : (
            <button className="signin" onClick={() => signIn(instance)}>
              Sign in with Microsoft
            </button>
          )}
        </div>
      </header>

      {signedIn && (
        <nav className="tabs">
          <button className={view === 'search' ? 'active' : ''} onClick={() => setView('search')}>
            Search
          </button>
          <button className={view === 'favorites' ? 'active' : ''} onClick={() => setView('favorites')}>
            My favorites ({favorites.length})
          </button>
          {isContributor && (
            <button className={view === 'import' ? 'active' : ''} onClick={() => setView('import')}>
              Import words
            </button>
          )}
        </nav>
      )}

      {favError && <p className="message error">{favError}</p>}

      <main>
        {view === 'search' && (
          <>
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
            {!signedIn && results.length > 0 && <p className="message">Sign in to save words to your favorites.</p>}

            <WordList items={results} signedIn={signedIn} favoriteIds={favoriteIds} onToggle={toggleFavorite} />
          </>
        )}

        {view === 'import' && isContributor && <ImportView />}

        {view === 'favorites' && (
          <>
            {favorites.length === 0 && <p className="message">No favorites yet. Tap ☆ next to a word to save it.</p>}
            <WordList items={favorites} signedIn={signedIn} favoriteIds={favoriteIds} onToggle={toggleFavorite} />
          </>
        )}
      </main>

      <footer>Multi-cloud term project · Azure + AWS</footer>
    </div>
  );
}

function WordList(props: {
  items: SearchResult[];
  signedIn: boolean;
  favoriteIds: Set<number>;
  onToggle: (id: number) => void;
}) {
  return (
    <ol className="results">
      {props.items.map((r) => {
        const isFav = props.favoriteIds.has(r.id);
        return (
          <li key={r.id}>
            <div className="row">
              <div>
                <div className="headword">
                  {r.headword}
                  {r.partOfSpeech && <span className="pos">{r.partOfSpeech}</span>}
                </div>
                <div className="translations">{r.translations ?? '—'}</div>
              </div>
              {props.signedIn && (
                <button
                  className={`star ${isFav ? 'on' : ''}`}
                  onClick={() => props.onToggle(r.id)}
                  aria-label={isFav ? `Remove ${r.headword} from favorites` : `Add ${r.headword} to favorites`}
                >
                  {isFav ? '★' : '☆'}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
