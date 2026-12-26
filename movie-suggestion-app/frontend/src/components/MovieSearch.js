import React, { useEffect, useRef, useState } from 'react';
import api, { errorMessage, posterUrl } from '../api';

// TMDB autocomplete. Calls onSelect with the search result.
function MovieSearch({ onSelect, disabled }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(-1);
  const boxRef = useRef(null);

  useEffect(() => {
    const close = e => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setOpen(false);
      return undefined;
    }
    let alive = true;
    const t = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get('/tmdb/search', { params: { query: query.trim() } });
        if (!alive) return;
        setResults(res.data || []);
        setActive(-1);
        setOpen(true);
      } catch (err) {
        if (alive) {
          setError(errorMessage(err, 'Movie search is not working right now'));
          setResults([]);
        }
      } finally {
        if (alive) setLoading(false);
      }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [query]);

  const choose = movie => {
    setQuery('');
    setOpen(false);
    onSelect(movie);
  };

  const onKeyDown = e => {
    if (!open || !results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(results.length - 1, i + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(0, i - 1)); }
    if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(results[active]); }
    if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="search" ref={boxRef}>
      <label htmlFor="movie-search" className="visually-hidden">Search for a Movie</label>
      <input
        id="movie-search"
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls="movie-search-results"
        aria-autocomplete="list"
        placeholder="Search for a movie to suggest…"
        value={query}
        disabled={disabled}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {loading && <div className="spinner" style={{ position: 'absolute', right: 12, top: 8, width: 24, height: 24 }} />}
      {error && <div className="alert alert-error" style={{ marginTop: 8 }}>{error}</div>}
      {open && (
        <div className="search-results" id="movie-search-results" role="listbox">
          {results.length === 0 ? (
            <div className="subtle" style={{ padding: 16 }}>No movies found for “{query}”.</div>
          ) : results.map((m, i) => (
            <button type="button" role="option" aria-selected={i === active} key={m.tmdb_id} className="search-result" onClick={() => choose(m)}>
              {m.poster_path ? <img src={posterUrl(m.poster_path, 'w92')} alt="" /> : <span className="thumb" />}
              <span className="grow">
                <strong>{m.title}</strong>
                <span className="subtle" style={{ display: 'block' }}>
                  {m.release_year}{m.vote_average ? ` · ★ ${Number(m.vote_average).toFixed(1)}` : ''}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default MovieSearch;
