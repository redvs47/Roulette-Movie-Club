import { useRef, useState } from 'react';
import api, { errorMessage, posterUrl } from '../api';
import Avatar, { AvatarChoices } from './Avatar';
import MovieSearch from './MovieSearch';
import { GENRES, toggleLimited } from '../lib/profile';

// Picture, favorite movie and director of all time, favorite genres and genres to
// avoid. Used right after sign-up and on the Profile. Every change saves at once.
export default function TastesEditor({ account, onChange, onError, compact = false }) {
  const allTime = account.all_time || { movie: null, director: null, favorite_genres: [], avoid_genres: [] };
  const [busy, setBusy] = useState(false);
  const file = useRef(null);

  const saveTastes = async patch => {
    try {
      const r = await api.put('/me/tastes', patch);
      onChange({ ...account, all_time: r.data });
    } catch (err) {
      onError(errorMessage(err, 'Could not save that'));
    }
  };

  const setAvatar = async run => {
    setBusy(true);
    try {
      const r = await run();
      onChange({ ...account, avatar: r.data.avatar });
    } catch (err) {
      onError(errorMessage(err, 'Could not save your picture'));
    } finally {
      setBusy(false);
    }
  };

  const upload = e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) return onError('Pick a picture under 3 MB');
    const form = new FormData();
    form.append('photo', f);
    setAvatar(() => api.post('/me/avatar', form));
  };

  const fav = allTime.favorite_genres || [];
  const avoid = allTime.avoid_genres || [];
  const name = account.name || account.username;

  return (
    <div className={`tastes stack${compact ? ' compact' : ''}`}>
      <section aria-labelledby="pic-title" className="tastes-block">
        <h3 id="pic-title">Profile Picture</h3>
        <div className="row" style={{ gap: 'var(--sp-4)' }}>
          <Avatar avatar={account.avatar} name={name} size={72} />
          <div className="row" style={{ gap: 8 }}>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} />
            <button type="button" className="btn btn-sm" onClick={() => file.current && file.current.click()} disabled={busy}>Upload a Photo</button>
            {account.avatar && <button type="button" className="btn btn-sm" onClick={() => setAvatar(() => api.delete('/me/avatar'))} disabled={busy}>Remove</button>}
          </div>
        </div>
        <p className="subtle">Or pick a movie avatar:</p>
        <AvatarChoices
          value={account.avatar && account.avatar.kind === 'preset' ? account.avatar.id : null}
          onPick={id => setAvatar(() => api.put('/me/avatar', { preset: id }))}
        />
      </section>

      <section aria-labelledby="fav-movie-title" className="tastes-block">
        <h3 id="fav-movie-title">Favorite Movie of All Time</h3>
        {allTime.movie ? (
          <div className="picked-movie">
            {allTime.movie.poster_path ? <img src={posterUrl(allTime.movie.poster_path, 'w92')} alt="" width={46} height={69} /> : <span className="poster-blank" />}
            <strong className="grow">{allTime.movie.title}{allTime.movie.release_year ? ` (${allTime.movie.release_year})` : ''}</strong>
            <button type="button" className="btn btn-sm" onClick={() => saveTastes({ movie: null })}>Change</button>
          </div>
        ) : <MovieSearch placeholder="Search for your favorite movie…" label="Search for your favorite movie" onSelect={m => saveTastes({ movie: m })} />}
      </section>

      <section aria-labelledby="fav-director-title" className="tastes-block">
        <h3 id="fav-director-title">Favorite Director of All Time</h3>
        {allTime.director ? (
          <div className="picked-movie">
            <strong className="grow">{allTime.director.name}</strong>
            <button type="button" className="btn btn-sm" onClick={() => saveTastes({ director: null })}>Change</button>
          </div>
        ) : <MovieSearch directors placeholder="Search for your favorite director…" label="Search for your favorite director" onSelect={d => saveTastes({ director: { id: d.id, name: d.name } })} />}
      </section>

      <section aria-labelledby="fav-genres-title" className="tastes-block">
        <h3 id="fav-genres-title">Favorite Genres</h3>
        <p className="subtle">Pick up to 3. Your clubs see these when choosing a themed month.</p>
        <GenreChips picked={fav} disabled={avoid} max={3} label="Favorite genres" onToggle={id => saveTastes({ favoriteGenres: toggleLimited(fav, id, 3) })} />
      </section>

      <section aria-labelledby="avoid-genres-title" className="tastes-block">
        <h3 id="avoid-genres-title">Genres to Avoid</h3>
        <p className="subtle">Pick up to 5. If the wheel lands on one, you get a heads-up. Your club's pick still stands.</p>
        <GenreChips picked={avoid} disabled={fav} max={5} label="Genres to avoid" onToggle={id => saveTastes({ avoidGenres: toggleLimited(avoid, id, 5) })} />
      </section>
    </div>
  );
}

function GenreChips({ picked, disabled, max, label, onToggle }) {
  return (
    <div className="genre-chips" role="group" aria-label={label}>
      {GENRES.map(g => {
        const on = picked.includes(g.id);
        const off = disabled.includes(g.id) || (!on && picked.length >= max);
        return (
          <button key={g.id} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} disabled={off} onClick={() => onToggle(g.id)}>
            {g.name}
          </button>
        );
      })}
    </div>
  );
}
