import React, { useEffect, useState } from 'react';
import api, { posterUrl } from '../../api';
import MovieSearch from '../MovieSearch';
import { Poster } from './Hero';
import { suggestionPayload, canSpin, DEADLINE_OPTIONS, displayName } from '../../lib/session';
import ModeOptions from '../ModeOptions';

function SuggestPanel({ session, suggestions, view, user, onSuggest, onModeChange, onSpin }) {
  const [pending, setPending] = useState(null);
  const [spinning, setSpinning] = useState(false);
  const mine = suggestions.find(s => s.user_id === user.id);
  const guest = session.me && session.me.is_guest;
  const [pastPicks, setPastPicks] = useState(null);

  // A Rewatch Night only takes movies the club already watched
  useEffect(() => {
    if (!session.is_rewatch || guest) return;
    api.get(`/groups/${session.group_id}/page`).then(r => setPastPicks(r.data.history.filter(h => h.tmdb_id))).catch(() => setPastPicks([]));
  }, [session.is_rewatch, session.group_id, guest]);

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
          <div className="stack">
            <ModeOptions value={session.watch_model} onChange={id => onModeChange({ watchModel: id })} />
            {session.watch_model === 'solo' && (
              <div className="segmented" role="group" aria-label="Deadline">
                {DEADLINE_OPTIONS.map(o => (
                  <button key={o.days} type="button" aria-pressed={Number(session.deadline_duration) === o.days}
                    onClick={() => onModeChange({ watchModel: 'solo', deadlineDuration: o.days })}>{o.label}</button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="suggest-title">
        <h2 id="suggest-title">{mine ? 'Your Pick Is In' : session.is_rewatch ? 'Bring Back a Favorite' : 'Suggest a Movie'}</h2>
        {guest ? (
          <p className="muted" style={{ marginBottom: 0 }}>You're a guest for this movie night, so the club's members pick the movies. You can watch, review and join the discussion.</p>
        ) : mine ? (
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
        ) : session.is_rewatch ? (
          !pastPicks ? <p className="muted">Loading your club's past movies…</p> : (
            <>
              <p className="muted">It's a Rewatch Night, so pick a movie your club has already watched.</p>
              <ul className="poster-row">
                {pastPicks.map(h => (
                  <li key={h.session_id} className="theme-idea">
                    {h.poster_path ? <img src={posterUrl(h.poster_path, 'w185')} alt="" width={132} height={198} /> : <span className="poster-blank" />}
                    <strong>{h.movie_title}</strong>
                    <button type="button" className="btn btn-sm" onClick={() => setPending({ tmdb_id: h.tmdb_id, title: h.movie_title, poster_path: h.poster_path, release_year: null })}>Pick</button>
                  </li>
                ))}
              </ul>
            </>
          )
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
                  {s.me_seen && <span className="seen-badge" title="Only you see this. It's from your Letterboxd import.">Seen It</span>}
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
