import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { DEADLINE_OPTIONS } from '../lib/session';
import ClubArt from './ClubArt';
import Icon from './Icons';
import ModeOptions from './ModeOptions';
import { watchModeInfo } from '../lib/watchModes';

function GroupCard({ group, statusLabels, onOpen, onStart, onInvite, onError }) {
  const isLeader = Number(group.is_leader) === 1;
  const [showStart, setShowStart] = useState(false);
  const [mode, setMode] = useState(group.default_watch_model || 'solo');
  const [deadline, setDeadline] = useState(7);
  const [rewatch, setRewatch] = useState(false);
  const [muted, setMuted] = useState(false);
  const [session, setSession] = useState(null);

  useEffect(() => {
    api.get(`/groups/${group.id}/mute`).then(r => setMuted(Boolean(r.data.muted))).catch(() => {});
    if (group.active_session_id) {
      api.get(`/groups/${group.id}/active-session`).then(r => setSession(r.data)).catch(() => {});
    }
  }, [group.id, group.active_session_id]);

  const toggleMute = async () => {
    const next = !muted;
    setMuted(next);
    try {
      await api.post(`/groups/${group.id}/mute`, { muted: next });
    } catch (err) {
      setMuted(!next);
      onError(errorMessage(err, 'Could not change notifications'));
    }
  };

  const canStart = Number(group.member_count) >= 2;

  return (
    <article id={`club-${group.id}`} className="card interactive stack">
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <ClubArt name={group.name} size={56} />
        <div className="grow">
          <h2 style={{ marginBottom: 4 }}><Link to={`/club/${group.id}`} className="club-link">{group.name}</Link></h2>
          <div className="row" style={{ gap: 8 }}>
            <span className="subtle">{group.member_count} member{Number(group.member_count) === 1 ? '' : 's'}</span>
            {isLeader && <span className="pill accent">Leader</span>}
            {session && <span className="pill success">{statusLabels[session.status] || session.status}</span>}
          </div>
        </div>
      </div>

      {isLeader && (
        <button type="button" className="btn btn-secondary" onClick={onInvite} style={{ gap: 8, alignSelf: 'flex-start' }}>
          <Icon name="invite" size={18} /> Invite Friends
        </button>
      )}

      {session ? (
        <button type="button" className="btn btn-primary" onClick={onOpen}>
          {session.selected_movie_title ? `Open ${session.selected_movie_title}` : 'Open Movie Night'}
        </button>
      ) : showStart ? (
        <div className="stack">
          {isLeader ? (
            <>
              <ModeOptions value={mode} onChange={setMode} />
              {mode === 'solo' && (
                <div className="segmented" role="group" aria-label="Deadline">
                  {DEADLINE_OPTIONS.map(o => (
                    <button key={o.days} type="button" aria-pressed={deadline === o.days} onClick={() => setDeadline(o.days)}>{o.label}</button>
                  ))}
                </div>
              )}
              <label className="choice">
                <input type="checkbox" checked={rewatch} onChange={e => setRewatch(e.target.checked)} />
                <span><strong>Rewatch Night</strong><span className="subtle"> · Once a year, bring back a movie the club already watched</span></span>
              </label>
            </>
          ) : (
            <p className="subtle" style={{ margin: 0 }}>Uses the club's default, {watchModeInfo(group.default_watch_model).name}: {watchModeInfo(group.default_watch_model).description} The leader can change it before the pick.</p>
          )}
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => onStart(isLeader ? { watchModel: mode, deadlineDuration: deadline, ...(rewatch ? { rewatch: true } : {}) } : {})}>Start</button>
            <button type="button" className="btn btn-ghost" onClick={() => setShowStart(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-secondary" disabled={!canStart} onClick={() => setShowStart(true)}>
          {canStart ? 'Start a Movie Night' : 'Needs 2 Members to Start'}
        </button>
      )}

      <label className="row between" style={{ margin: 0, cursor: 'pointer' }}>
        <span className="subtle">Mute This Club's Notifications</span>
        <span className="toggle">
          <input type="checkbox" checked={muted} onChange={toggleMute} />
          <span />
        </span>
      </label>
    </article>
  );
}

export default GroupCard;
