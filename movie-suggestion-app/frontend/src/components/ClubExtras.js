import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import MovieSearch from './MovieSearch';
import Stars from './Stars';
import { GENRES } from '../lib/profile';
import { themeEndDefault } from '../lib/club';

const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

// The club's themed month: what it is, movies that fit, and (for the leader) setting it
export function ThemePanel({ group, active, clubGenres, isLeader, onChanged, onError }) {
  const theme = group.theme;
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState('genre');
  const [value, setValue] = useState('');
  const [director, setDirector] = useState(null);
  const [until, setUntil] = useState(themeEndDefault());
  const [ideas, setIdeas] = useState(null);
  const [busy, setBusy] = useState(false);
  const collecting = active && active.status === 'collecting_suggestions';

  useEffect(() => {
    if (!theme) { setIdeas(null); return; }
    api.get(`/groups/${group.id}/theme/suggestions`).then(r => setIdeas(r.data)).catch(() => setIdeas(null));
  }, [group.id, theme && theme.kind, theme && theme.value]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async clear => {
    setBusy(true);
    try {
      const body = clear ? {} : kind === 'director'
        ? { kind, value: director && director.id, label: director && director.name, until: new Date(`${until}T23:59:00`).toISOString() }
        : { kind, value: Number(value), until: new Date(`${until}T23:59:00`).toISOString() };
      if (!clear && !body.value) throw new Error(kind === 'director' ? 'Pick a director' : `Pick a ${kind}`);
      await api.put(`/groups/${group.id}/theme`, body);
      setEditing(false);
      onChanged();
    } catch (err) {
      onError(err.response ? errorMessage(err, 'Could not save the theme') : err.message);
    } finally {
      setBusy(false);
    }
  };

  const suggest = async movie => {
    try {
      await api.post(`/sessions/${active.id}/suggestions`, {
        movieTitle: movie.title, tmdbId: movie.tmdb_id, posterPath: movie.poster_path, releaseYear: movie.release_year,
      });
      onChanged(`You suggested ${movie.title}.`);
    } catch (err) {
      onError(errorMessage(err, 'Could not suggest it'));
    }
  };

  if (!theme && !isLeader) return null;
  const ends = theme && new Date(theme.until);
  return (
    <section className="card stack theme-panel" aria-labelledby="theme-title">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <span className="eyebrow">Themed Month</span>
          <h2 id="theme-title" style={{ margin: 0 }}>{theme ? theme.label : 'No Theme Yet'}</h2>
          {theme && <span className="subtle">Until {ends.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}. Only movies that fit can be suggested.</span>}
        </div>
        {isLeader && !editing && (
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>{theme ? 'Change' : 'Set a Theme'}</button>
            {theme && <button type="button" className="btn btn-sm" onClick={() => save(true)} disabled={busy}>End Theme</button>}
          </div>
        )}
      </div>
      {!theme && isLeader && !editing && <p className="muted" style={{ margin: 0 }}>Pick a genre, a decade or a director for the month, and the app suggests movies that fit.</p>}

      {editing && (
        <div className="stack">
          <div className="segmented" role="group" aria-label="Theme kind">
            {[['genre', 'Genre'], ['decade', 'Decade'], ['director', 'Director']].map(([k, label]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setValue(''); setDirector(null); }}>{label}</button>
            ))}
          </div>
          {kind === 'genre' && (
            <>
              {clubGenres && clubGenres.length > 0 && <p className="subtle" style={{ margin: 0 }}>Your club loves: {clubGenres.map(g => g.name).join(', ')}</p>}
              <div className="genre-chips">
                {GENRES.map(g => (
                  <button key={g.id} type="button" className={`chip${Number(value) === g.id ? ' on' : ''}`} aria-pressed={Number(value) === g.id} onClick={() => setValue(g.id)}>{g.name}</button>
                ))}
              </div>
            </>
          )}
          {kind === 'decade' && (
            <div className="genre-chips">
              {DECADES.map(d => (
                <button key={d} type="button" className={`chip${Number(value) === d ? ' on' : ''}`} aria-pressed={Number(value) === d} onClick={() => setValue(d)}>{d}s</button>
              ))}
            </div>
          )}
          {kind === 'director' && (director
            ? <div className="picked-movie"><strong className="grow">{director.name}</strong><button type="button" className="btn btn-sm" onClick={() => setDirector(null)}>Change</button></div>
            : <MovieSearch directors onSelect={d => setDirector({ id: d.id, name: d.name })} />)}
          <div className="field">
            <label htmlFor="theme-until">Ends On</label>
            <input id="theme-until" type="date" value={until} onChange={e => setUntil(e.target.value)} />
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => save(false)} disabled={busy}>Save Theme</button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      )}

      {theme && ideas && ideas.note && <p className="subtle" style={{ margin: 0 }}>Movie ideas show up here once the server has a TMDB key.</p>}
      {theme && ideas && ideas.movies && ideas.movies.length > 0 && (
        <>
          <h3 style={{ margin: 0 }}>Movies That Fit</h3>
          <ul className="poster-row">
            {ideas.movies.slice(0, 12).map(m => (
              <li key={m.tmdb_id} className="theme-idea">
                {m.poster_path ? <img src={posterUrl(m.poster_path, 'w185')} alt="" width={132} height={198} /> : <span className="poster-blank" />}
                <strong>{m.title}</strong>
                <span className="subtle">{m.release_year}</span>
                {collecting && <button type="button" className="btn btn-sm" onClick={() => suggest(m)}>Suggest This</button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// Highest and lowest rated movies ever, and whose picks score best
export function HallOfFame({ hall }) {
  if (!hall || hall.movies_rated === 0) {
    return (
      <section className="card" aria-labelledby="hof-title">
        <h2 id="hof-title">Hall of Fame</h2>
        <p className="muted" style={{ margin: 0 }}>Once the club rates a few movies, the best and worst of all time show up here.</p>
      </section>
    );
  }
  return (
    <section className="card stack" aria-labelledby="hof-title">
      <h2 id="hof-title" style={{ margin: 0 }}>Hall of Fame</h2>
      <ol className="hof-list">
        {hall.best.map((m, i) => (
          <li key={m.session_id}>
            <span className="hof-rank">{i + 1}</span>
            {m.poster_path ? <img src={posterUrl(m.poster_path, 'w92')} alt="" width={40} height={60} /> : <span className="poster-blank" />}
            <Link to={`/session/${m.session_id}`} className="grow"><strong>{m.movie_title}</strong></Link>
            <span><Stars value={m.average} size={12} /> {m.average}</span>
          </li>
        ))}
      </ol>
      {hall.worst && (
        <p className="subtle" style={{ margin: 0 }}>
          Lowest rated: <Link to={`/session/${hall.worst.session_id}`}>{hall.worst.movie_title}</Link> at {hall.worst.average} stars
          {hall.worst.picked_by ? `, picked by ${hall.worst.picked_by}` : ''}
        </p>
      )}
      {hall.best_picker && (
        <p style={{ margin: 0 }}><strong>Best picker of all time:</strong> {hall.best_picker.username}, averaging {hall.best_picker.average} over {hall.best_picker.picks} picks</p>
      )}
    </section>
  );
}

// How often the wheel has landed on each member's suggestion
export function PickHistory({ history }) {
  if (!history || history.length === 0) return null;
  const top = Math.max(1, ...history.map(h => h.picked));
  return (
    <section className="card stack" aria-labelledby="picks-title">
      <h2 id="picks-title" style={{ margin: 0 }}>Pick History</h2>
      <p className="subtle" style={{ margin: 0 }}>How often the wheel has landed on each member's suggestion.</p>
      <ul className="vote-bars pick-history">
        {history.map(h => (
          <li key={h.user_id}>
            <span className="taste-name">{h.username}</span>
            <span className="vote-bar"><i style={{ width: `${(h.picked / top) * 100}%` }} /></span>
            <span className="subtle">{h.picked} of {h.suggested}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
