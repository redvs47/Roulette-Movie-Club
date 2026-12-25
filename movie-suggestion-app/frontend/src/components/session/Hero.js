import React from 'react';
import { posterUrl } from '../../api';

function Poster({ path, title, size = 'w500', className = 'poster' }) {
  if (!path) return <div className={`${className} poster-fallback`}>{title}</div>;
  return <img className={className} src={posterUrl(path, size)} alt={`${title} poster`} loading="lazy" />;
}

export { Poster };

function Hero({ session, details, children }) {
  const picked = Boolean(session.selected_movie_id);
  const backdrop = details && details.backdrop_url;

  return (
    <section className="hero">
      {backdrop && <div className="hero-backdrop" style={{ backgroundImage: `url(${backdrop})` }} />}
      <div className="hero-content">
        {picked && <Poster path={session.poster_path} title={session.selected_movie_title} />}
        <div className="grow">
          <p className="banner-eyebrow">{session.group_name}</p>
          {picked ? (
            <>
              <h1>{session.selected_movie_title}</h1>
              <p className="banner-meta">
                {[session.release_year, details && details.runtime ? `${details.runtime} min` : null,
                  details && details.genres ? details.genres.slice(0, 3).map(g => g.name).join(', ') : null]
                  .filter(Boolean).join(' · ')}
              </p>
            </>
          ) : (
            <>
              <h1>What are we watching?</h1>
              <p className="banner-meta">Everyone suggests one movie. Then the wheel picks one.</p>
            </>
          )}
          {children}
        </div>
      </div>
    </section>
  );
}

export default Hero;
