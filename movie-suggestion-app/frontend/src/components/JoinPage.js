import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import { normalizeInviteCode, displayName } from '../lib/session';
import ClubArt from './ClubArt';
import { watchModeInfo } from '../lib/watchModes';

// Opened from an invite link or a typed code: /join/A1B2C3D4.
// Shows the club first, then sends the request when you ask to join.
function JoinPage() {
  const { inviteCode } = useParams();
  const code = normalizeInviteCode(inviteCode);
  const navigate = useNavigate();
  const [club, setClub] = useState(null);
  const [state, setState] = useState('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let live = true;
    api.get(`/invites/${encodeURIComponent(code)}`)
      .then(r => { if (!live) return; setClub(r.data); setState(r.data.is_member ? 'member' : r.data.is_pending ? 'sent' : 'ready'); })
      .catch(err => { if (!live) return; setMessage(errorMessage(err, 'That invite did not work')); setState('error'); });
    return () => { live = false; };
  }, [code]);

  const ask = async () => {
    setState('sending');
    try {
      await api.post(`/groups/join/${encodeURIComponent(code)}`);
      setState('sent');
    } catch (err) {
      setMessage(errorMessage(err, 'Could not send your request'));
      setState('error');
    }
  };

  if (state === 'loading') {
    return <div className="page narrow"><div className="card"><div className="loading-screen" style={{ minHeight: 200 }}><div className="spinner" />Opening the invite…</div></div></div>;
  }

  if (state === 'error' && !club) {
    return (
      <div className="page narrow">
        <div className="card center stack">
          <h1>Couldn't Open That Invite</h1>
          <p className="muted">{message}</p>
          <Link to="/dashboard" className="btn btn-secondary">Go to Your Clubs</Link>
        </div>
      </div>
    );
  }

  const members = `${club.member_count} member${Number(club.member_count) === 1 ? '' : 's'}`;
  return (
    <div className="page narrow">
      <div className="card stack join-hero">
        <span className="subtle" style={{ color: 'var(--accent-text)', fontWeight: 800 }}>You're Invited</span>
        <ClubArt name={club.name} size={96} />
        <h1>{club.name}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {members} · led by {displayName(club.leader)} · {watchModeInfo(club.watch_model).name}
        </p>
        <p className="subtle" style={{ margin: 0 }}>{watchModeInfo(club.watch_model).description}</p>
        {club.movie_title && (
          <div className="invite-row" style={{ textAlign: 'left' }}>
            {club.poster_path && <img src={posterUrl(club.poster_path, 'w92')} alt="" width={42} height={63} style={{ borderRadius: 6, objectFit: 'cover' }} />}
            <div><div className="subtle">Watching Now</div><strong>{club.movie_title}</strong></div>
          </div>
        )}

        {state === 'member' && (
          <>
            <p className="muted">You're already in this club.</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate(`/dashboard#club-${club.group_id}`)}>Open Your Clubs</button>
          </>
        )}
        {(state === 'ready' || state === 'sending') && (
          <>
            <button type="button" className="btn btn-primary" onClick={ask} disabled={state === 'sending'} style={{ minWidth: 220 }}>
              {state === 'sending' ? 'Sending…' : 'Ask to Join'}
            </button>
            <p className="subtle" style={{ margin: 0 }}>{displayName(club.leader)} approves new members. You'll get a notification.</p>
          </>
        )}
        {state === 'sent' && (
          <>
            <p className="muted" role="status">Request sent. {displayName(club.leader)} will approve you, and you'll get a notification.</p>
            <Link to="/dashboard" className="btn btn-secondary">Go to Your Clubs</Link>
          </>
        )}
        {state === 'error' && <p className="alert alert-error" role="alert">{message}</p>}
      </div>
    </div>
  );
}

export default JoinPage;
