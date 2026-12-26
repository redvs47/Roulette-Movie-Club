import React from 'react';
import { initials } from '../../lib/session';

function priceLabel(p) {
  return typeof p.price === 'number' ? ` · $${p.price.toFixed(2)}` : '';
}

function ProviderList({ title, list }) {
  if (!list || !list.length) return null;
  return (
    <div style={{ marginBottom: 'var(--sp-4)' }}>
      <p className="subtle" style={{ marginBottom: 6 }}>{title}</p>
      <div className="provider-row">
        {list.map(p => {
          const body = <>{p.logo_url && <img src={p.logo_url} alt="" />}{p.name}{priceLabel(p)}</>;
          return p.web_url
            ? <a className="provider" key={p.name} href={p.web_url} target="_blank" rel="noopener noreferrer">{body}</a>
            : <span className="provider" key={p.name}>{body}</span>;
        })}
      </div>
    </div>
  );
}

// Watchmode's free plan asks for credit wherever its data shows; TMDB's list comes from JustWatch
export function ProviderCredit({ source }) {
  if (source === 'watchmode') {
    return <p className="subtle" style={{ marginBottom: 0 }}>Streaming data from <a href="https://www.watchmode.com/" target="_blank" rel="noopener noreferrer">Watchmode</a>.</p>;
  }
  return <p className="subtle" style={{ marginBottom: 0 }}>Streaming data from JustWatch, through TMDB.</p>;
}

function MovieDetails({ details, session }) {
  if (!details) return <div className="loading-screen" style={{ minHeight: 200 }}><div className="spinner" />Loading details…</div>;
  if (details.unavailable) {
    return (
      <div className="card">
        <h2>{session.selected_movie_title}</h2>
        <p className="muted">{session.overview || 'More details will show once movie data is available.'}</p>
        <p className="subtle" style={{ marginBottom: 0 }}>Cast, crew and streaming info come from TMDB, which isn't reachable right now.</p>
      </div>
    );
  }

  const directors = (details.crew || []).filter(c => c.job === 'Director');
  const writers = (details.crew || []).filter(c => c.job === 'Writer');
  const providers = details.providers;

  return (
    <div className="two-col">
      <div className="stack" style={{ gap: 'var(--sp-5)' }}>
        <section className="card">
          {details.tagline && <p className="accent" style={{ fontStyle: 'italic' }}>{details.tagline}</p>}
          <p>{details.overview}</p>
          <div className="row">
            {details.vote_average ? <span className="pill">★ {Number(details.vote_average).toFixed(1)} on TMDB</span> : null}
            {details.runtime ? <span className="pill">{Math.floor(details.runtime / 60)}h {details.runtime % 60}m</span> : null}
            {details.release_date && <span className="pill">{details.release_date}</span>}
          </div>
          {details.trailer && (
            <a className="btn btn-secondary" style={{ marginTop: 'var(--sp-4)' }} href={`https://www.youtube.com/watch?v=${details.trailer.key}`} target="_blank" rel="noreferrer">
              Watch the trailer
            </a>
          )}
        </section>

        {details.cast && details.cast.length > 0 && (
          <section>
            <h2>Cast</h2>
            <div className="cast-row">
              {details.cast.map(person => (
                <div className="cast" key={`${person.name}-${person.character}`}>
                  {person.profile_path ? <img src={person.profile_path} alt="" loading="lazy" /> : <span className="avatar-lg">{initials(person.name)}</span>}
                  <div className="name">{person.name}</div>
                  <div className="subtle">{person.character}</div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <aside className="stack" style={{ gap: 'var(--sp-5)' }}>
        <section className="card">
          <h2>Where to Watch</h2>
          {providers && ['flatrate', 'free', 'rent', 'buy'].some(k => providers[k] && providers[k].length) ? (
            <>
              <ProviderList title="Streaming" list={providers.flatrate} />
              <ProviderList title="Free" list={providers.free} />
              <ProviderList title="Rent" list={providers.rent} />
              <ProviderList title="Buy" list={providers.buy} />
              <ProviderCredit source={providers.source} />
            </>
          ) : (
            <p className="muted" style={{ marginBottom: 0 }}>No streaming options listed for your region yet.</p>
          )}
        </section>
        {(directors.length > 0 || writers.length > 0) && (
          <section className="card">
            <h2>Crew</h2>
            {directors.length > 0 && <p><span className="subtle">Directed By</span><br />{directors.map(d => d.name).join(', ')}</p>}
            {writers.length > 0 && <p style={{ marginBottom: 0 }}><span className="subtle">Written By</span><br />{writers.map(d => d.name).join(', ')}</p>}
          </section>
        )}
      </aside>
    </div>
  );
}

export default MovieDetails;
