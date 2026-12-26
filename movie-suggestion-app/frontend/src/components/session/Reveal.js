import React, { useEffect, useMemo, useRef, useState } from 'react';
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
            <button type="button" className="btn btn-primary btn-lg" onClick={onDone} autoFocus>See the Details</button>
          </>
        )}
      </div>
    </div>
  );
}

export default Reveal;
