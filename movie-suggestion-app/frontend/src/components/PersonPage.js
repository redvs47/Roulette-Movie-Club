import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import Avatar from './Avatar';
import Stars from './Stars';
import { genreName } from '../lib/profile';

// Someone else's profile: clubmates can always see it, others only if they share the link
export default function PersonPage() {
  const { username } = useParams();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get(`/people/${encodeURIComponent(username)}`).then(r => setP(r.data)).catch(err => setError(errorMessage(err, 'Profile not found')));
  }, [username]);
  if (error) return <div className="page"><div className="alert alert-error" role="alert">{error}</div></div>;
  if (!p) return <div className="page"><p className="muted">Loading…</p></div>;
  const at = p.all_time || {};
  return (
    <div className="page profile">
      <header className="profile-head">
        <Avatar avatar={p.avatar} name={p.username} size={72} />
        <div className="grow"><h1>{p.username}</h1><p className="muted" style={{ margin: 0 }}>{p.watched} movies rated</p></div>
      </header>
      {(at.movie || at.director || (at.favorite_genres || []).length > 0) && (
        <section className="card">
          <h2>All-Time Favorites</h2>
          <div className="all-time-row">
            {at.movie && <div><span className="subtle">Movie</span><br /><strong>{at.movie.title}</strong></div>}
            {at.director && <div><span className="subtle">Director</span><br /><strong>{at.director.name}</strong></div>}
            {(at.favorite_genres || []).length > 0 && <div><span className="subtle">Genres</span><br /><strong>{at.favorite_genres.map(genreName).join(', ')}</strong></div>}
          </div>
        </section>
      )}
      {p.favorites.length > 0 && (
        <section className="card">
          <h2>Top 4 Favorites</h2>
          <ul className="favorites">
            {p.favorites.map(f => <li key={f.tmdb_id}>{f.poster_path ? <img src={posterUrl(f.poster_path, 'w342')} alt={f.title} /> : <span className="poster-blank fav-blank">{f.title}</span>}</li>)}
          </ul>
        </section>
      )}
      <section className="card">
        <h2>Reviews</h2>
        {p.reviews.length === 0 ? <p className="muted">No reviews yet.</p> : (
          <ul className="watched-list">
            {p.reviews.map((r, i) => (
              <li key={i} className="watchlist-row">
                {r.poster_path ? <img src={posterUrl(r.poster_path, 'w92')} alt="" width={46} height={69} /> : <span className="poster-blank" />}
                <span className="watched-info grow">
                  <span className="watched-title">{r.movie_title}</span>
                  <Stars value={r.stars} size={14} />
                  {r.review && <span className="watched-review">{r.review}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
