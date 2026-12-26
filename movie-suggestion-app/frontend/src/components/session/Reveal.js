import React, { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api';
import { Poster } from './Hero';
import { revealSequence, displayName } from '../../lib/session';

// Fast cycle through every suggestion that slows down and lands on the pick
function Reveal({ result, onDone }) {
  const sequence = useMemo(
    () => revealSequence(result.candidates || [], result.selectedSuggestionId, 3),
    [result]
  );
  const reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [index, setIndex] = useState(reduced ? Math.max(0, sequence.length - 1) : 0);
  const [landed, setLanded] = useState(reduced || sequence.length <= 1);
  const timer = useRef(null);

  useEffect(() => {
    if (landed) return undefined;
    // Delay grows each step: quick blur at first, a slow crawl at the end
    const step = i => {
      if (i >= sequence.length - 1) {
        setIndex(sequence.length - 1);
        setLanded(true);
        return;
      }
      const progress = i / sequence.length;
      const delay = 60 + Math.pow(progress, 3) * 520;
      timer.current = setTimeout(() => {
        setIndex(i + 1);
        step(i + 1);
      }, delay);
    };
    step(0);
    return () => clearTimeout(timer.current);
  }, [sequence, landed]);

  const current = sequence[index] || result.selectedMovie;
  const movie = result.selectedMovie;
  const [trailer, setTrailer] = useState(null);

  // The trailer link is fetched once the wheel lands, so the button is ready
  useEffect(() => {
    if (!landed || !movie) return undefined;
    let alive = true;
    const id = movie.tmdb_id;
    const req = id
      ? api.get(`/tmdb/movie/${id}/trailer`, { params: { title: `${movie.movie_title} ${movie.release_year || ''}`.trim() } })
      : Promise.resolve({ data: { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${movie.movie_title} trailer`)}` } });
    req.then(r => alive && setTrailer(r.data && r.data.url)).catch(() => {});
    return () => { alive = false; };
  }, [landed, movie]);

  return (
    <div className="reveal-overlay" role="dialog" aria-modal="true" aria-label="Movie Pick">
      <p className="eyebrow">{landed ? 'Tonight\u2019s Pick' : 'Spinning\u2026'}</p>
      <div className={`reveal-stage ${landed ? 'landed' : 'spinning'}`}>
        <div className="reveal-light" />
        <Poster key={landed ? 'final' : index} path={current && current.poster_path} title={current && current.movie_title} size="w500" />
      </div>
      <div className="reveal-caption" aria-live="polite">
        {landed && (
          <>
            <h2>{movie.movie_title}{movie.release_year ? ` (${movie.release_year})` : ''}</h2>
            <p className="muted">Suggested by {movie.username ? displayName(movie.username) : 'a club member'}</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              {trailer && /^https:\/\/(www\.)?youtube\.com\//.test(trailer) && (
                <a className="btn btn-lg" href={trailer} target="_blank" rel="noopener noreferrer">Watch the Trailer</a>
              )}
              <button type="button" className="btn btn-primary btn-lg" onClick={onDone} autoFocus>See the Details</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default Reveal;
