import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import Stars from './Stars';
import { displayName, formatDate } from '../lib/session';

// Your profile: Year in Review, every movie you've watched with your rating and
// review, and the account links (Settings, About, Log Out)
export default function Profile({ user, onLogout }) {
  const [watched, setWatched] = useState(null);
  const [year, setYear] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    Promise.all([api.get('/me/watched'), api.get('/me/year')])
      .then(([w, y]) => { setWatched(w.data); setYear(y.data); })
      .catch(err => setError(errorMessage(err, 'Could not load your profile')));
  }, []);

  const name = displayName(user.username);
  return (
    <div className="page profile">
      <header className="profile-head">
        <span className="account-dot profile-dot" aria-hidden="true">{(user.username || '?')[0].toUpperCase()}</span>
        <div>
          <h1>{name}</h1>
          {year && <p className="muted" style={{ margin: 0 }}>{year.clubs.length} {year.clubs.length === 1 ? 'club' : 'clubs'}</p>}
        </div>
      </header>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {year && (
        <section className="card" aria-labelledby="year-title">
          <h2 id="year-title">Your {year.year} Year in Review</h2>
          <div className="stat-row">
            <div className="stat"><span className="stat-num">{year.watched_count}</span><span className="subtle">Watched</span></div>
            <div className="stat"><span className="stat-num">{year.average_rating ?? '–'}</span><span className="subtle">Your average</span></div>
            <div className="stat"><span className="stat-num">{year.picks}</span><span className="subtle">Your picks</span></div>
          </div>
          {year.clubs.length > 0 && (
            <>
              <h3>Each Club's Year</h3>
              <ul className="club-years">
                {year.clubs.map(c => (
                  <li key={c.group_id}>
                    <strong>{c.name}</strong>
                    <span className="subtle">
                      {c.movies} {c.movies === 1 ? 'movie' : 'movies'}
                      {c.average != null && <> · average {c.average}</>}
                      {c.best_picker && <> · best picks: {c.best_picker.username} ({c.best_picker.average})</>}
                      {c.top_movie && <> · top rated: {c.top_movie.title}</>}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="card" aria-labelledby="watched-title">
        <h2 id="watched-title">Watched{watched ? ` (${watched.length})` : ''}</h2>
        {watched && watched.length === 0 && <p className="muted">Movies you watch with your clubs show up here, with your rating and review.</p>}
        {watched && watched.length > 0 && (
          <ul className="watched-list">
            {watched.map(w => (
              <li key={w.session_id}>
                <button type="button" className="watched-row" onClick={() => setOpen(w)} aria-label={`${w.movie_title}: open your review`}>
                  {w.poster_path ? <img src={posterUrl(w.poster_path, 'w92')} alt="" width={46} height={69} /> : <span className="poster-blank" />}
                  <span className="watched-info">
                    <span className="watched-title">{w.movie_title}</span>
                    <span className="subtle">{w.group_name} · {formatDate(w.watched_at)}</span>
                    {w.stars ? <Stars value={w.stars} size={14} /> : <span className="subtle">Not rated yet</span>}
                    {w.review && <span className="watched-review">{w.review}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card profile-links">
        <Link to="/settings">Settings</Link>
        <Link to="/about">About Reel Society</Link>
        <button type="button" className="link-btn" onClick={onLogout}>Log Out</button>
      </section>

      {open && <ReviewDialog item={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ReviewDialog({ item, onClose }) {
  const panel = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    panel.current && panel.current.focus();
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); before && before.focus && before.focus(); };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title" tabIndex={-1} ref={panel}>
        <span className="sheet-grip" aria-hidden="true" />
        <div className="review-dialog-head">
          {item.poster_path && <img src={posterUrl(item.poster_path, 'w185')} alt="" width={84} height={126} />}
          <div>
            <h2 id="review-dialog-title" style={{ margin: 0 }}>{item.movie_title}</h2>
            <p className="subtle" style={{ margin: '4px 0' }}>
              {item.group_name} · {formatDate(item.watched_at)}{item.picked_by && <> · picked by {item.picked_by}</>}
            </p>
            {item.stars ? <Stars value={item.stars} size={20} /> : <span className="subtle">Not rated yet</span>}
          </div>
        </div>
        {item.review ? <p className="review-text">{item.review}</p> : <p className="muted">You didn't write a review for this one.</p>}
        <div className="row">
          <Link className="btn" to={`/session/${item.session_id}`}>{item.stars ? 'Edit Review' : 'Rate It'}</Link>
          <button type="button" className="btn btn-primary" onClick={onClose}>Close</button>
        </div>
      </section>
    </div>
  );
}
