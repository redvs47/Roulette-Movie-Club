import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import Avatar from './Avatar';
import LetterboxdImport from './LetterboxdImport';
import MovieSearch from './MovieSearch';
import Stars from './Stars';
import TastesEditor from './TastesEditor';
import PrivacySafety from './PrivacySafety';
import { formatDate, myName } from '../lib/session';
import { genreName } from '../lib/profile';
import { drawYearCard, shareCanvas, yearCardYear } from '../lib/shareCards';

// Your profile: who you are to your clubs, your tastes, favorites, stats, Year in
// Review, taste match, badges, watchlist, every movie you've watched with your
// rating and review, Letterboxd import, and the account links
export default function Profile({ user, onUserChange, onLogout }) {
  const [watched, setWatched] = useState(null);
  const [year, setYear] = useState(null);
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [w, y, p] = await Promise.all([api.get('/me/watched'), api.get('/me/year'), api.get('/me/profile')]);
      setWatched(w.data);
      setYear(y.data);
      setProfile(p.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your profile'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const name = myName(user);
  const stats = profile && profile.stats;
  const allTime = user.all_time || {};
  const changeUser = u => { setError(''); onUserChange(u); };

  return (
    <div className="page profile">
      <header className="profile-head">
        <Avatar avatar={user.avatar} name={name} size={72} />
        <div className="grow">
          <h1>{name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {user.show_real_name ? `@${user.username} · ` : ''}
            {year ? `${year.clubs.length} ${year.clubs.length === 1 ? 'club' : 'clubs'}` : ''}
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(e => !e)} aria-expanded={editing}>
          {editing ? 'Done' : 'Edit Profile'}
        </button>
      </header>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {note && <p className="sheet-note" role="status">{note}</p>}

      {editing && (
        <section className="card stack" aria-labelledby="edit-title">
          <h2 id="edit-title" style={{ margin: 0 }}>Edit Profile</h2>
          <NameSetting user={user} onChange={changeUser} onError={setError} />
          <TastesEditor account={user} onChange={changeUser} onError={setError} />
        </section>
      )}

      {!editing && (allTime.movie || allTime.director || (allTime.favorite_genres || []).length > 0) && (
        <section className="card all-time" aria-labelledby="alltime-title">
          <h2 id="alltime-title">All-Time Favorites</h2>
          <div className="all-time-row">
            {allTime.movie && (
              <div className="picked-movie">
                {allTime.movie.poster_path ? <img src={posterUrl(allTime.movie.poster_path, 'w92')} alt="" width={46} height={69} /> : <span className="poster-blank" />}
                <span><span className="subtle">Movie</span><br /><strong>{allTime.movie.title}</strong></span>
              </div>
            )}
            {allTime.director && <div><span className="subtle">Director</span><br /><strong>{allTime.director.name}</strong></div>}
            {(allTime.favorite_genres || []).length > 0 && (
              <div><span className="subtle">Genres</span><br /><strong>{allTime.favorite_genres.map(genreName).join(', ')}</strong></div>
            )}
          </div>
        </section>
      )}

      {profile && <Favorites favorites={profile.favorites} onSaved={load} onError={setError} />}

      {stats && (
        <section className="card" aria-labelledby="stats-title">
          <h2 id="stats-title">Stats</h2>
          <div className="stat-row">
            <div className="stat"><span className="stat-num">{stats.watched}</span><span className="subtle">Watched</span></div>
            <div className="stat"><span className="stat-num">{stats.average_rating ?? '–'}</span><span className="subtle">Average rating</span></div>
            <div className="stat"><span className="stat-num stat-word">{stats.top_director ? stats.top_director.name : '–'}</span><span className="subtle">Most-watched director</span></div>
          </div>
          <p className="subtle" style={{ marginBottom: 0 }}>
            {stats.favorite_genres.length
              ? <>Most-watched genres: {stats.favorite_genres.map(g => g.name).join(', ')}</>
              : 'Your most-watched genres show up once you watch a few movies.'}
          </p>
        </section>
      )}

      {year && <YearInReview year={year} user={user} onNote={setNote} onError={setError} />}

      {profile && (
        <section className="card" aria-labelledby="taste-title">
          <h2 id="taste-title">Taste Match</h2>
          {profile.taste_match.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Rate {profile.taste_match_min} movies that a clubmate also rated to see how your tastes line up.</p>
          ) : (
            <ul className="taste-list">
              {profile.taste_match.map(t => (
                <li key={t.user_id}>
                  <span className="taste-name">{t.username}</span>
                  <span className="vote-bar"><i style={{ width: `${Math.max(0, t.match)}%` }} /></span>
                  <strong>{t.match}%</strong>
                  <span className="subtle">{t.shared} movies</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {profile && (
        <section className="card" aria-labelledby="badges-title">
          <h2 id="badges-title">Badges</h2>
          <ul className="badge-grid">
            {profile.badges.map(b => (
              <li key={b.id} className={b.earned ? 'earned' : ''}>
                <span className="badge-mark" aria-hidden="true">{b.earned ? '★' : '☆'}</span>
                <strong>{b.name}</strong>
                <span className="subtle">{b.description}</span>
                <span className="visually-hidden">{b.earned ? 'Earned' : 'Not earned yet'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {profile && <Watchlist items={profile.watchlist} onChanged={load} onNote={setNote} onError={setError} />}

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

      {profile && (
        <section className="card" aria-labelledby="lb-title">
          <h2 id="lb-title">From Letterboxd</h2>
          <LetterboxdImport summary={profile.letterboxd} onChanged={load} onNote={setNote} onError={setError} />
        </section>
      )}

      <PrivacySafety user={user} onUserChange={changeUser} onLogout={onLogout} onNote={setNote} onError={setError} />

      <section className="card profile-links">
        <Link to="/settings">Settings</Link>
        <Link to="/about">About Reel Society</Link>
        <button type="button" className="link-btn" onClick={onLogout}>Log Out</button>
      </section>

      {open && <ReviewDialog item={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

// Whether clubmates see your username (the default) or your own name
function NameSetting({ user, onChange, onError }) {
  const [realName, setRealName] = useState(user.real_name || '');
  const [busy, setBusy] = useState(false);
  const save = async show => {
    setBusy(true);
    try {
      const r = await api.put('/me/name', { realName, showRealName: show });
      onChange({ ...user, ...r.data });
    } catch (err) {
      onError(errorMessage(err, 'Could not save your name'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="tastes-block" aria-labelledby="name-title">
      <h3 id="name-title">How Clubmates See You</h3>
      <div className="choice-row" role="radiogroup" aria-label="Name shown to clubmates">
        <label className="choice">
          <input type="radio" name="name-choice" checked={!user.show_real_name} onChange={() => save(false)} disabled={busy} />
          <span><strong>Username</strong><span className="subtle"> · {user.username}</span></span>
        </label>
        <label className="choice">
          <input type="radio" name="name-choice" checked={!!user.show_real_name} onChange={() => save(true)} disabled={busy || !realName.trim()} />
          <span><strong>Your name</strong>{user.real_name ? <span className="subtle"> · {user.real_name}</span> : null}</span>
        </label>
      </div>
      <div className="field" style={{ marginTop: 'var(--sp-3)' }}>
        <label htmlFor="real-name">Your Name</label>
        <div className="row" style={{ gap: 8 }}>
          <input id="real-name" type="text" maxLength={40} value={realName} onChange={e => setRealName(e.target.value)} placeholder="Only shown if you pick it above" />
          <button type="button" className="btn btn-sm" disabled={busy || realName === (user.real_name || '')} onClick={() => save(!!user.show_real_name && !!realName.trim())}>Save</button>
        </div>
      </div>
    </section>
  );
}

function Favorites({ favorites, onSaved, onError }) {
  const [editing, setEditing] = useState(false);
  const [list, setList] = useState(favorites);
  useEffect(() => setList(favorites), [favorites]);

  const save = async next => {
    setList(next);
    try {
      await api.put('/me/favorites', {
        favorites: next.map(f => ({ tmdbId: f.tmdb_id, title: f.title, posterPath: f.poster_path, releaseYear: f.release_year })),
      });
      onSaved();
    } catch (err) {
      onError(errorMessage(err, 'Could not save your favorites'));
    }
  };

  const add = movie => {
    if (list.length >= 4 || list.some(f => f.tmdb_id === movie.tmdb_id)) return;
    save([...list, { tmdb_id: movie.tmdb_id, title: movie.title, poster_path: movie.poster_path, release_year: movie.release_year }]);
  };

  return (
    <section className="card" aria-labelledby="fav-title">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 id="fav-title" style={{ margin: 0 }}>Top 4 Favorites</h2>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(e => !e)}>{editing ? 'Done' : 'Edit'}</button>
      </div>
      <ul className="favorites">
        {[0, 1, 2, 3].map(i => {
          const f = list[i];
          return (
            <li key={i}>
              {f ? (
                <>
                  {f.poster_path ? <img src={posterUrl(f.poster_path, 'w342')} alt={f.title} /> : <span className="poster-blank fav-blank">{f.title}</span>}
                  {editing && (
                    <button type="button" className="btn btn-sm fav-remove" onClick={() => save(list.filter(x => x.tmdb_id !== f.tmdb_id))} aria-label={`Remove ${f.title}`}>Remove</button>
                  )}
                </>
              ) : <span className="poster-blank fav-blank">{editing ? 'Add one below' : 'Empty'}</span>}
            </li>
          );
        })}
      </ul>
      {editing && list.length < 4 && <MovieSearch placeholder="Search for a favorite…" label="Search for a favorite movie" onSelect={add} />}
      {!editing && list.length === 0 && <p className="muted" style={{ marginBottom: 0 }}>Pin four movies that show your taste at a glance.</p>}
    </section>
  );
}

function YearInReview({ year, user, onNote, onError }) {
  const shareYear = yearCardYear();
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      const y = shareYear === year.year ? year : (await api.get('/me/year', { params: { year: shareYear } })).data;
      const fav = user.all_time && user.all_time.movie;
      const canvas = await drawYearCard({
        name: myName(user),
        year: y.year,
        watched: y.watched_count,
        average: y.average_rating,
        picks: y.picks,
        top: y.top_rated.map(t => ({ title: t.movie_title, posterPath: t.poster_path, stars: t.stars })),
        genre: y.favorite_genre,
        director: y.top_director,
        favorite: fav ? { title: fav.title, posterPath: fav.poster_path, releaseYear: fav.release_year } : null,
      });
      const how = await shareCanvas(canvas, `reel-society-${y.year}.png`, `My ${y.year} in movies`);
      if (how === 'downloaded') onNote('Your Year in Review card was saved as a picture.');
    } catch (err) {
      onError(errorMessage(err, 'Could not make the card'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-labelledby="year-title">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 id="year-title" style={{ margin: 0 }}>Your {year.year} Year in Review</h2>
        {shareYear && <button type="button" className="btn btn-sm btn-primary" onClick={share} disabled={busy}>{busy ? 'Making…' : `Share ${shareYear} Card`}</button>}
      </div>
      <div className="stat-row" style={{ marginTop: 'var(--sp-3)' }}>
        <div className="stat"><span className="stat-num">{year.watched_count}</span><span className="subtle">Watched</span></div>
        <div className="stat"><span className="stat-num">{year.average_rating ?? '–'}</span><span className="subtle">Your average</span></div>
        <div className="stat"><span className="stat-num">{year.picks}</span><span className="subtle">Your picks</span></div>
      </div>
      {!shareYear && <p className="subtle" style={{ marginBottom: 0 }}>Your shareable Year in Review card opens up in December.</p>}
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
  );
}

function Watchlist({ items, onChanged, onNote, onError }) {
  const [nights, setNights] = useState([]);
  const [suggesting, setSuggesting] = useState(null);

  useEffect(() => {
    api.get('/home')
      .then(r => setNights((r.data.active || []).filter(n => n.status === 'collecting_suggestions')))
      .catch(() => {});
  }, []);

  const add = async movie => {
    try {
      await api.post('/me/watchlist', { tmdbId: movie.tmdb_id, title: movie.title, posterPath: movie.poster_path, releaseYear: movie.release_year });
      onChanged();
    } catch (err) {
      onError(errorMessage(err, 'Could not add it to your watchlist'));
    }
  };
  const remove = async id => {
    try {
      await api.delete(`/me/watchlist/${id}`);
      onChanged();
    } catch (err) {
      onError(errorMessage(err, 'Could not remove it'));
    }
  };
  const suggest = async (item, night) => {
    setSuggesting(null);
    try {
      await api.post(`/sessions/${night.id}/suggestions`, {
        movieTitle: item.title, tmdbId: item.tmdb_id, posterPath: item.poster_path, releaseYear: item.release_year,
      });
      onNote(`You suggested ${item.title} for ${night.group_name}.`);
    } catch (err) {
      onError(errorMessage(err, 'Could not suggest it'));
    }
  };

  return (
    <section className="card stack" aria-labelledby="watchlist-title">
      <h2 id="watchlist-title" style={{ margin: 0 }}>Watchlist{items.length ? ` (${items.length})` : ''}</h2>
      <MovieSearch placeholder="Add a movie to your watchlist…" label="Add a movie to your watchlist" onSelect={add} />
      {items.length === 0 ? <p className="muted" style={{ margin: 0 }}>Movies you want to see, ready to suggest in any club.</p> : (
        <ul className="watched-list">
          {items.map(w => (
            <li key={w.tmdb_id || `${w.title}-${w.release_year}`} className="watchlist-row">
              {w.poster_path ? <img src={posterUrl(w.poster_path, 'w92')} alt="" width={46} height={69} /> : <span className="poster-blank" />}
              <span className="watched-info grow">
                <span className="watched-title">{w.title}{w.release_year ? ` (${w.release_year})` : ''}</span>
                {w.source === 'letterboxd' && <span className="subtle">From Letterboxd</span>}
              </span>
              {w.tmdb_id && (
                <span className="row" style={{ gap: 6 }}>
                  {nights.length > 0 && (
                    suggesting === w.tmdb_id
                      ? nights.map(n => <button key={n.id} type="button" className="btn btn-sm btn-primary" onClick={() => suggest(w, n)}>{n.group_name}</button>)
                      : <button type="button" className="btn btn-sm" onClick={() => setSuggesting(w.tmdb_id)}>Suggest</button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={() => remove(w.tmdb_id)} aria-label={`Remove ${w.title}`}>Remove</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReviewDialog({ item, onClose }) {
  const panel = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    if (panel.current) panel.current.focus();
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (before && before.focus) before.focus(); };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title" tabIndex={-1} ref={panel}>
        <span className="sheet-grip" aria-hidden="true" />
        <div className="review-dialog-head">
          {item.poster_path && <img src={posterUrl(item.poster_path, 'w185')} alt="" width={84} height={126} />}
          <div>
            <h2 id="review-dialog-title" style={{ margin: 0 }}>{item.movie_title}</h2>
            <p className="subtle" style={{ margin: '4px 0' }}>{item.group_name} · {formatDate(item.watched_at)}</p>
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
