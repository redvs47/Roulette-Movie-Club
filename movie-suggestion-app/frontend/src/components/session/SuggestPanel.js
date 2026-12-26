import React, { useState } from 'react';
import MovieSearch from '../MovieSearch';
import { Poster } from './Hero';
import { suggestionPayload, canSpin, DEADLINE_OPTIONS, displayName } from '../../lib/session';

function SuggestPanel({ session, suggestions, view, user, onSuggest, onModeChange, onSpin }) {
  const [pending, setPending] = useState(null);
  const [spinning, setSpinning] = useState(false);
  const mine = suggestions.find(s => s.user_id === user.id);

  const confirm = async () => {
    await onSuggest(suggestionPayload(pending));
    setPending(null);
  };

  const spin = async () => {
    setSpinning(true);
    await onSpin();
    setSpinning(false);
  };

  return (
    <div className="stack" style={{ gap: 'var(--sp-5)' }}>
      {view.canChooseMode && (
        <section className="card" aria-labelledby="mode-title">
          <h2 id="mode-title">Watch Mode</h2>
          <p className="muted">You're the leader, so you choose how the club watches.</p>
          <div className="row">
            <div className="segmented" role="group" aria-label="Watch Mode">
              <button type="button" aria-pressed={session.watch_model === 'solo'} onClick={() => onModeChange({ watchModel: 'solo' })}>Solo Mode</button>
              <button type="button" aria-pressed={session.watch_model === 'party'} onClick={() => onModeChange({ watchModel: 'party' })}>Party Mode</button>
            </div>
            {session.watch_model === 'solo' && (
              <div className="segmented" role="group" aria-label="Deadline">
                {DEADLINE_OPTIONS.map(o => (
                  <button key={o.days} type="button" aria-pressed={Number(session.deadline_duration) === o.days}
                    onClick={() => onModeChange({ watchModel: 'solo', deadlineDuration: o.days })}>{o.label}</button>
                ))}
              </div>
            )}
          </div>
          <p className="subtle" style={{ marginTop: 'var(--sp-3)', marginBottom: 0 }}>
            {session.watch_model === 'solo'
              ? 'Everyone picks their own watch date before the deadline.'
              : 'You add a few times, everyone votes, and the most votes wins.'}
          </p>
        </section>
      )}

      <section className="card" aria-labelledby="suggest-title">
        <h2 id="suggest-title">{mine ? 'Your Pick Is In' : 'Suggest a Movie'}</h2>
        {mine ? (
          <p className="muted" style={{ marginBottom: 0 }}>You suggested <strong>{mine.movie_title}</strong>. Waiting on the rest of the club.</p>
        ) : pending ? (
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ width: 110 }}><Poster path={pending.poster_path} title={pending.title} size="w185" /></div>
            <div className="grow stack">
              <div>
                <h3 style={{ marginBottom: 4 }}>{pending.title} <span className="subtle">{pending.release_year}</span></h3>
                <p className="muted" style={{ margin: 0 }}>{(pending.overview || '').slice(0, 220)}{pending.overview && pending.overview.length > 220 ? '…' : ''}</p>
              </div>
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={confirm}>Suggest This Movie</button>
                <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>Pick Another</button>
              </div>
            </div>
          </div>
        ) : (
          <MovieSearch onSelect={setPending} />
        )}
      </section>

      <section aria-labelledby="pool-title">
        <div className="section-title">
          <h2 id="pool-title">In the Wheel ({suggestions.length})</h2>
          <span className="subtle">{Math.max(0, 2 - suggestions.length) > 0 ? `${2 - suggestions.length} more to spin` : 'Ready to spin'}</span>
        </div>
        {suggestions.length === 0 ? (
          <div className="empty">No suggestions yet. Be the first.</div>
        ) : (
          <div className="poster-grid">
            {suggestions.map(s => (
              <div className="poster-card" key={s.id}>
                <Poster path={s.poster_path} title={s.movie_title} size="w342" />
                <div className="meta">
                  <div className="title" title={s.movie_title}>{s.movie_title}</div>
                  <div className="subtle">from {s.user_id === user.id ? 'you' : displayName(s.username)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="center">
        <button type="button" className="btn btn-primary btn-lg" disabled={!canSpin(session, suggestions) || spinning} onClick={spin}>
          {spinning ? 'Spinning…' : 'Spin the wheel'}
        </button>
        {suggestions.length < 2 && <p className="subtle" style={{ marginTop: 8 }}>The wheel needs at least 2 suggestions.</p>}
      </div>
    </div>
  );
}

export default SuggestPanel;
