import React from 'react';
import Logo from './Logo';
import tmdbLogo from '../assets/tmdb-logo.png';

// About and credits. TMDB asks for its approved logo and this exact notice in an
// About or Credits section, with its logo less prominent than ours.
export const TMDB_NOTICE = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';

function About() {
  return (
    <div className="page narrow about-page">
      <div className="center stack" style={{ alignItems: 'center', gap: 'var(--sp-2)', marginBottom: 'var(--sp-6)' }}>
        <Logo size={88} />
        <h1 style={{ margin: 0 }}>Reel Society</h1>
        <p className="muted" style={{ margin: 0 }}>Movie nights for your club</p>
      </div>

      <section className="settings-section" aria-labelledby="movie-data-title">
        <h2 id="movie-data-title">Movie Data</h2>
        {/* TMDB's approved "Alt short (blue)" logo, unchanged, on a white plate so it reads in every theme */}
        <span className="tmdb-plate"><img src={tmdbLogo} alt="The Movie Database (TMDB)" height="16" /></span>
        <p>{TMDB_NOTICE}</p>
        <p className="muted">Movie details, posters and cast come from The Movie Database (TMDB). <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">themoviedb.org</a></p>
      </section>

      <section className="settings-section" aria-labelledby="watch-title">
        <h2 id="watch-title">Where to Watch</h2>
        <p>Streaming availability data from <a href="https://www.watchmode.com/" target="_blank" rel="noopener noreferrer">Watchmode</a>.</p>
        <p className="muted">When Watchmode isn't set up, the list comes from JustWatch, through TMDB.</p>
      </section>

      <section className="settings-section" aria-labelledby="fonts-title">
        <h2 id="fonts-title">Fonts</h2>
        <p className="muted">Big Shoulders Display, Instrument Sans, Fraunces and Public Sans, under the SIL Open Font License.</p>
      </section>
    </div>
  );
}

export default About;
