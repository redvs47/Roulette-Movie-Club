import React, { useEffect, useState } from 'react';
import api, { errorMessage } from '../api';
import { DEADLINE_OPTIONS, formatInviteCode } from '../lib/session';
import ClubArt from './ClubArt';
import Icon from './Icons';

function GroupCard({ group, statusLabels, onOpen, onStart, onInvite, onError }) {
  const isLeader = Number(group.is_leader) === 1;
  const [showStart, setShowStart] = useState(false);
  const [mode, setMode] = useState(group.default_watch_model || 'solo');
  const [deadline, setDeadline] = useState(7);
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
          <h2 style={{ marginBottom: 4 }}>{group.name}</h2>
          <div className="row" style={{ gap: 8 }}>
            <span className="subtle">{group.member_count} member{Number(group.member_count) === 1 ? '' : 's'}</span>
            {isLeader && <span className="pill accent">Leader</span>}
            {session && <span className="pill success">{statusLabels[session.status] || session.status}</span>}
          </div>
        </div>
      </div>

      <div className="invite-row">
        <div className="grow">
          <div className="subtle">Invite code</div>
          <div className="code" style={{ background: 'none', padding: 0, fontSize: 18 }}>{formatInviteCode(group.invite_code)}</div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onInvite} style={{ gap: 8 }}>
          <Icon name="invite" size={18} /> Invite
        </button>
      </div>

      {session ? (
        <button type="button" className="btn btn-primary" onClick={onOpen}>
          {session.selected_movie_title ? `Open ${session.selected_movie_title}` : 'Open movie night'}
        </button>
      ) : showStart ? (
        <div className="stack">
          {isLeader ? (
            <>
              <div className="segmented" role="group" aria-label="Watch mode">
                <button type="button" aria-pressed={mode === 'solo'} onClick={() => setMode('solo')}>Solo Mode</button>
                <button type="button" aria-pressed={mode === 'party'} onClick={() => setMode('party')}>Party Mode</button>
              </div>
              <p className="subtle" style={{ margin: 0 }}>
                {mode === 'solo' ? 'Everyone watches on their own before a deadline.' : 'The club votes on a time to watch together.'}
              </p>
              {mode === 'solo' && (
                <div className="segmented" role="group" aria-label="Deadline">
                  {DEADLINE_OPTIONS.map(o => (
                    <button key={o.days} type="button" aria-pressed={deadline === o.days} onClick={() => setDeadline(o.days)}>{o.label}</button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="subtle" style={{ margin: 0 }}>Uses the club's default mode. The leader can change it before the pick.</p>
          )}
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => onStart(isLeader ? { watchModel: mode, deadlineDuration: deadline } : {})}>Start</button>
            <button type="button" className="btn btn-ghost" onClick={() => setShowStart(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-secondary" disabled={!canStart} onClick={() => setShowStart(true)}>
          {canStart ? 'Start a movie night' : 'Needs 2 members to start'}
        </button>
      )}

      <label className="row between" style={{ margin: 0, cursor: 'pointer' }}>
        <span className="subtle">Mute this club's notifications</span>
        <span className="toggle">
          <input type="checkbox" checked={muted} onChange={toggleMute} />
          <span />
        </span>
      </label>
    </article>
  );
}

export default GroupCard;
