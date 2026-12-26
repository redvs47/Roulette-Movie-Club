import React, { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../../api';
import { formatDateTime, initials, toLocalInputValue, fromLocalInputValue, displayName } from '../../lib/session';

function WatchPanel({ session, view, onChanged, onError }) {
  const [members, setMembers] = useState(null);
  const [date, setDate] = useState(session.me.personal_watch_date ? toLocalInputValue(session.me.personal_watch_date) : '');
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    api.get(`/sessions/${session.id}/watch-status`).then(r => setMembers(r.data)).catch(() => setMembers([]));
  }, [session.id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const saveDate = async e => {
    e.preventDefault();
    try {
      await api.post(`/sessions/${session.id}/watch-date`, { watchDate: fromLocalInputValue(date) });
      setEditing(false);
      onChanged();
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not save your watch date'));
    }
  };

  const markWatched = async () => {
    try {
      await api.post(`/sessions/${session.id}/mark-watched`);
      onChanged();
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not mark it as watched'));
    }
  };

  const watchedCount = (members || []).filter(m => m.has_watched).length;
  const reviewedCount = (members || []).filter(m => m.has_reviewed).length;
  const solo = session.watch_model === 'solo';
  const showDateForm = solo && (view.needsWatchDate || editing);

  return (
    <>
      <section className="card" aria-labelledby="plan-title">
        <h2 id="plan-title">{solo ? 'Your Plan' : 'Watch Party'}</h2>
        {!solo && session.scheduled_watch_time && (
          <p className="muted">The club is watching together on <strong>{formatDateTime(session.scheduled_watch_time)}</strong>.</p>
        )}
        {showDateForm ? (
          <form onSubmit={saveDate} className="stack">
            <label htmlFor="watch-date">When will you watch it?</label>
            <input id="watch-date" type="datetime-local" value={date} onChange={e => setDate(e.target.value)}
              min={toLocalInputValue(new Date())} max={session.deadline_date ? toLocalInputValue(session.deadline_date) : undefined} required />
            <div className="row">
              <button type="submit" className="btn btn-primary" disabled={!date}>Save My Watch Date</button>
              {editing && <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
            </div>
            {session.deadline_date && <p className="subtle" style={{ margin: 0 }}>Pick a time before {formatDateTime(session.deadline_date)}.</p>}
          </form>
        ) : solo && session.me.personal_watch_date ? (
          <div className="row between">
            <p style={{ margin: 0 }}>You're watching on <strong>{formatDateTime(session.me.personal_watch_date)}</strong>.</p>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}>Change</button>
          </div>
        ) : null}

        <div style={{ marginTop: 'var(--sp-4)' }}>
          {view.canMarkWatched ? (
            <button type="button" className="btn btn-primary btn-lg btn-block" onClick={markWatched}>I've watched the movie</button>
          ) : (
            <div className="alert alert-success" style={{ marginBottom: 0 }}>
              You've watched it.{view.canReview ? ' Record your review below to unlock everyone else\u2019s.' : ''}
            </div>
          )}
        </div>
      </section>

      <section className="card" aria-labelledby="board-title">
        <div className="section-title" style={{ marginBottom: 'var(--sp-2)' }}>
          <h2 id="board-title" style={{ margin: 0 }}>Who's Watched</h2>
          {members && <span className="subtle">{watchedCount}/{members.length} watched · {reviewedCount} reviewed</span>}
        </div>
        {members === null ? <div className="spinner" /> : (
          <ul className="member-list">
            {members.map(m => (
              <li key={m.user_id}>
                <span className="avatar">{initials(m.username)}</span>
                <div className="grow">
                  <strong>{displayName(m.username)}</strong>
                  {solo && <div className="subtle">{m.personal_watch_date ? `Plans to watch ${formatDateTime(m.personal_watch_date)}` : 'No date yet'}</div>}
                </div>
                {m.has_reviewed ? <span className="pill accent">Reviewed</span>
                  : m.has_watched ? <span className="pill success">Watched</span>
                    : <span className="pill">Not yet</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default WatchPanel;
