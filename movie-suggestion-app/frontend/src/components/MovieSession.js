import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import { sessionView, STATUS_LABELS, timeLeft } from '../lib/session';
import Hero from './session/Hero';
import SuggestPanel from './session/SuggestPanel';
import Reveal from './session/Reveal';
import MovieDetails from './session/MovieDetails';
import VotingCalendar from './session/VotingCalendar';
import WatchPanel from './session/WatchPanel';
import RatingPanel from './session/RatingPanel';
import Chat from './session/Chat';
import CalendarButtons from './session/CalendarButtons';
import LeaderControls from './session/LeaderControls';
import ShareNightCard from './session/ShareNightCard';
import { GuestPass, PlayTogether, PredictScore } from './session/NightExtras';
import Icon from './Icons';
import { watchModeInfo } from '../lib/watchModes';

function MovieSession({ user }) {
  const { sessionId } = useParams();
  const [session, setSession] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [details, setDetails] = useState(null);
  const [reveal, setReveal] = useState(null);
  const [tab, setTab] = useState('night');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, sug] = await Promise.all([
        api.get(`/sessions/${sessionId}`),
        api.get(`/sessions/${sessionId}/suggestions`),
      ]);
      setSession(s.data);
      setSuggestions(sug.data);
      setLoadError('');
    } catch (err) {
      setLoadError(errorMessage(err, 'Could not load this movie night'));
    }
  }, [sessionId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  // TMDB details for the picked movie (cast, crew, where to watch)
  const tmdbId = session && session.selected_movie_id ? session.tmdb_id : null;
  useEffect(() => {
    if (!tmdbId) return;
    let alive = true;
    Promise.all([
      api.get(`/tmdb/movie/${tmdbId}`),
      api.get(`/tmdb/movie/${tmdbId}/providers`).catch(() => ({ data: null })),
    ])
      .then(([d, p]) => alive && setDetails({ ...d.data, providers: p.data }))
      .catch(() => alive && setDetails({ unavailable: true }));
    return () => { alive = false; };
  }, [tmdbId]);

  if (loadError && !session) {
    return (
      <div className="page narrow">
        <div className="card center">
          <h1>Can't Open This Movie Night</h1>
          <p className="muted">{loadError}</p>
          <Link to="/dashboard" className="btn btn-secondary">Back to Your Clubs</Link>
        </div>
      </div>
    );
  }
  if (!session) return <div className="loading-screen"><div className="spinner" />Loading movie night…</div>;

  const view = sessionView(session);
  const run = async (fn, fallback) => {
    setError('');
    try {
      await fn();
      await load();
    } catch (err) {
      setError(errorMessage(err, fallback));
    }
  };

  const veto = async () => {
    const title = session.selected_movie_title || 'this movie';
    if (!window.confirm(`Use your veto? You get one per movie night. ${title} leaves the wheel, and it spins again for everyone.`)) return;
    spin('veto');
  };

  const spin = async (kind = false) => {
    setError('');
    try {
      const path = kind === 'veto' ? 'veto' : kind === true ? 'respin' : 'select-movie';
      const res = await api.post(`/sessions/${sessionId}/${path}`);
      setReveal(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not pick a movie'));
      load();
    }
  };

  // Clubs with the Poster Header design see the movie's poster behind the whole movie night
  const posterBehind = session.club_layout !== 'stubs' && session.poster_path ? posterUrl(session.poster_path, 'w342') : '';

  return (
    <div className={`page${posterBehind ? ' has-poster-bg' : ''}`}>
      {posterBehind && <div className="page-poster" aria-hidden="true" style={{ backgroundImage: `url("${posterBehind}")` }} />}
      <Hero session={session} details={details}>
        <div className="banner-status">
          <span className="pill accent">{STATUS_LABELS[session.status] || session.status}</span>
          <span className="pill">{session.watch_model === 'party' ? 'Party Mode' : 'Solo Mode'}</span>
          {session.deadline_date && session.status !== 'closed' && <span className="pill warning">{timeLeft(session.deadline_date)}</span>}
          {(session.theme_label || (session.theme && session.status === 'collecting_suggestions' && session.theme.label)) && (
            <span className="pill">Theme: {session.theme_label || session.theme.label}</span>
          )}
          {session.is_rewatch && <span className="pill">Rewatch Night</span>}
          {session.me && session.me.is_guest && <span className="pill">You're a Guest</span>}
          <span>{session.member_count} members</span>
        </div>
      </Hero>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {session.me && session.me.avoid_genres_hit && session.me.avoid_genres_hit.length > 0 && session.status !== 'closed' && (
        <p className="heads-up" role="note">
          Heads-up: this pick is {session.me.avoid_genres_hit.join(' and ')}, which you said you'd rather skip. The club's pick still stands.
        </p>
      )}

      {!view.canChooseMode && session.status !== 'closed' && (
        <p className="subtle mode-note"><strong>{watchModeInfo(session.watch_model).name}:</strong> {watchModeInfo(session.watch_model).description}</p>
      )}

      {view.picked && (
        <div className="tabs pill-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'night'} onClick={() => setTab('night')}>Movie Night</button>
          <button role="tab" aria-selected={tab === 'details'} onClick={() => setTab('details')}>Details</button>
          <button role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>Reviews and Chat{!view.chatUnlocked && <span className="tab-lock"><Icon name="lock" size={14} /></span>}</button>
        </div>
      )}

      {view.stage === 'suggest' && (
        <SuggestPanel
          session={session}
          suggestions={suggestions}
          view={view}
          user={user}
          onSuggest={body => run(() => api.post(`/sessions/${sessionId}/suggestions`, body), 'Could not add your suggestion')}
          onModeChange={body => run(() => api.put(`/sessions/${sessionId}/watch-mode`, body), 'Could not change the watch mode')}
          onSpin={spin}
        />
      )}

      {view.picked && tab === 'night' && (
        <div className="two-col">
          <div className="stack" style={{ gap: 'var(--sp-5)' }}>
            {(session.can_veto || (session.vetoes && session.vetoes.length > 0)) && (
              <section className="card stack" aria-labelledby="veto-title">
                <h2 id="veto-title">Vetoes</h2>
                <p className="muted" style={{ margin: 0 }}>
                  {session.me && session.me.used_veto
                    ? "You've used your veto for this movie night."
                    : 'Everyone gets one veto per movie night. Using it spins the wheel again without this movie.'}
                </p>
                {session.vetoes && session.vetoes.length > 0 && (
                  <ul className="rating-list">
                    {session.vetoes.map(v => <li key={v.user_id}>{v.username} vetoed {v.movie_title}</li>)}
                  </ul>
                )}
                {session.can_veto && <div><button type="button" className="btn" onClick={veto}>Veto This Pick</button></div>}
              </section>
            )}
            {view.stage === 'voting' && <VotingCalendar session={session} view={view} onChanged={load} onError={setError} />}
            {view.stage === 'watching' && session.watch_model === 'party' && <PlayTogether session={session} onError={setError} />}
            {view.stage === 'watching' && <WatchPanel session={session} view={view} onChanged={load} onError={setError} />}
            {view.stage === 'watching' && view.canReview && (
              <button type="button" className="btn btn-primary" onClick={() => setTab('chat')}>Record Your Video Review in the Chat</button>
            )}
            {view.stage === 'closed' && <div className="empty">This movie night is closed. Thanks for watching together.</div>}
            {(view.stage === 'watching' || view.stage === 'closed') && session.selected_movie_id && (
              <RatingPanel sessionId={session.id} userId={user && user.id} onError={setError} />
            )}
          </div>
          <aside className="stack" style={{ gap: 'var(--sp-5)' }}>
            {view.showCalendar && <CalendarButtons sessionId={session.id} onError={setError} />}
            {session.selected_movie_id && (session.status === 'closed' || (session.me && session.me.has_watched)) && (
              <ShareNightCard session={session} onError={setError} />
            )}
            {session.selected_movie_id && session.status !== 'closed' && <PredictScore session={session} onError={setError} />}
            {session.status === 'closed' && <PredictScore session={session} onError={setError} />}
            {!(session.me && session.me.is_guest) && session.status !== 'closed' && <GuestPass session={session} onError={setError} />}
            {view.isLeader && session.status !== 'closed' && (
              <LeaderControls session={session} canRespin={view.canRespin} onRespin={() => spin(true)} onChanged={load} onError={setError} />
            )}
          </aside>
        </div>
      )}

      {view.picked && tab === 'details' && <MovieDetails details={details} session={session} />}

      {view.picked && tab === 'chat' && (
        <Chat session={session} user={user} unlocked={view.chatUnlocked} canReview={view.canReview} needsWatchFirst={view.needsWatchFirst} onReviewTab={() => setTab('night')} onReviewed={load} />
      )}

      {reveal && (
        <Reveal
          result={reveal}
          onDone={() => { setReveal(null); setTab('details'); load(); }}
        />
      )}
    </div>
  );
}

export default MovieSession;
