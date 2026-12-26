import { useCallback, useEffect, useRef, useState } from 'react';
import api, { errorMessage } from '../api';
import { letterboxdRows } from '../lib/letterboxd';

// Brings in a member's Letterboxd export (watched, ratings, watchlist CSV files).
// Only they see it, and it never stops anyone suggesting a movie.
export default function LetterboxdImport({ summary, onChanged, onNote, onError, showList = true }) {
  const [busy, setBusy] = useState(false);
  const [films, setFilms] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const input = useRef(null);
  const has = Boolean(summary && (summary.watched || summary.watchlist));

  const loadFilms = useCallback(() => {
    api.get('/me/letterboxd').then(r => setFilms(r.data.films)).catch(() => {});
  }, []);
  useEffect(() => { if (showList && has) loadFilms(); }, [showList, has, loadFilms]);

  const pick = async e => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      const body = { watched: [], ratings: [], watchlist: [] };
      for (const f of files) {
        if (!/\.csv$/i.test(f.name)) throw new Error(`${f.name} isn't a CSV file. Unzip your Letterboxd export first.`);
        const { kind, rows } = letterboxdRows(f.name, await f.text());
        if (kind) body[kind].push(...rows);
      }
      if (!body.watched.length && !body.ratings.length && !body.watchlist.length) {
        throw new Error('Pick watched.csv, ratings.csv or watchlist.csv from your Letterboxd export.');
      }
      // Sent in batches of 1,000, so a long history fits in each request
      const rows = Object.entries(body).flatMap(([kind, list]) => list.map(row => [kind, row]));
      let r;
      for (let i = 0; i < rows.length; i += 1000) {
        const batch = { watched: [], ratings: [], watchlist: [] };
        for (const [kind, row] of rows.slice(i, i + 1000)) batch[kind].push(row);
        r = await api.post('/me/letterboxd', batch);
      }
      const s = r.data.summary;
      onNote(`Imported from Letterboxd: ${s.watched} watched, ${s.rated} rated, ${s.watchlist} on your watchlist.`);
      onChanged();
      if (showList) loadFilms();
    } catch (err) {
      onError(err.response ? errorMessage(err, 'Could not import that file') : err.message);
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (!window.confirm('Remove everything you imported from Letterboxd? Your Reel Society ratings stay.')) return;
    await api.delete('/me/letterboxd').catch(() => {});
    setFilms(null);
    onChanged();
  };

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        {has
          ? `${summary.watched} watched, ${summary.rated} rated, ${summary.watchlist} on your watchlist. Only you see these, and they never stop anyone suggesting a movie.`
          : 'Already on Letterboxd? On Letterboxd, open Settings, then Data, and export your data. Unzip it, then pick watched.csv, ratings.csv and watchlist.csv here.'}
      </p>
      <div className="row">
        <input ref={input} type="file" accept=".csv,text/csv" multiple hidden onChange={pick} />
        <button type="button" className="btn" onClick={() => input.current && input.current.click()} disabled={busy}>
          {busy ? 'Importing…' : has ? 'Import Again' : 'Import CSV Files'}
        </button>
        {has && <button type="button" className="btn btn-sm" onClick={clear}>Remove Import</button>}
      </div>
      {showList && films && films.length > 0 && (
        <ul className="lb-list">
          {(showAll ? films : films.slice(0, 12)).map((f, i) => (
            <li key={`${f.title}-${f.year}-${i}`}>
              <span>{f.title}{f.year ? ` (${f.year})` : ''}</span>
              {f.rating != null && <span className="subtle">★ {f.rating}</span>}
            </li>
          ))}
        </ul>
      )}
      {showList && films && films.length > 12 && (
        <button type="button" className="link-btn subtle" onClick={() => setShowAll(s => !s)}>{showAll ? 'Show Fewer' : `Show All ${films.length}`}</button>
      )}
    </div>
  );
}
