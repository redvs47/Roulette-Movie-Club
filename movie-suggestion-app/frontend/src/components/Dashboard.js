import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { groupsWithPendingRequests, pendingActionPath, inviteLink, initials, STATUS_LABELS } from '../lib/session';
import GroupCard from './GroupCard';

function Dashboard({ user }) {
  const navigate = useNavigate();
  const [groups, setGroups] = useState(null);
  const [pending, setPending] = useState({}); // groupId -> requests
  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState('solo');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadGroups = useCallback(async () => {
    try {
      const res = await api.get('/groups');
      setGroups(res.data);
      // Load requests only once groups (with is_leader) have arrived
      const leaderGroups = groupsWithPendingRequests(res.data);
      const entries = await Promise.all(
        leaderGroups.map(g => api.get(`/groups/${g.id}/pending`).then(r => [g.id, r.data]).catch(() => [g.id, []]))
      );
      setPending(Object.fromEntries(entries));
    } catch (err) {
      setError(errorMessage(err, 'Could not load your groups'));
      setGroups([]);
    }
  }, []);

  useEffect(() => { loadGroups(); }, [loadGroups]);

  const flash = msg => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 4000);
  };

  const createGroup = async e => {
    e.preventDefault();
    try {
      await api.post('/groups', { name: newName, watchModel: newMode });
      setNewName('');
      flash('Group created. Share the invite code to bring people in.');
      loadGroups();
    } catch (err) {
      setError(errorMessage(err, 'Could not create the group'));
    }
  };

  const joinGroup = async e => {
    e.preventDefault();
    try {
      const res = await api.post(`/groups/join/${encodeURIComponent(code.trim())}`);
      setCode('');
      flash(`Request sent to ${res.data.groupName}. The leader will approve you.`);
    } catch (err) {
      setError(errorMessage(err, 'Could not join with that code'));
    }
  };

  const decide = async (groupId, request, action) => {
    try {
      await api.post(pendingActionPath(groupId, request.id, action));
      flash(action === 'approve' ? `${request.username} is in.` : `Request from ${request.username} declined.`);
      loadGroups();
    } catch (err) {
      setError(errorMessage(err, 'Could not update that request'));
    }
  };

  const startSession = async (group, options) => {
    try {
      const res = await api.post('/sessions', { groupId: group.id, ...options });
      navigate(`/session/${res.data.id}`);
    } catch (err) {
      setError(errorMessage(err, 'Could not start a movie night'));
    }
  };

  const copyInvite = async group => {
    const link = inviteLink(group.invite_code);
    try {
      await navigator.clipboard.writeText(link);
      flash('Invite link copied.');
    } catch {
      flash(`Invite link: ${link}`);
    }
  };

  const pendingEntries = Object.entries(pending).filter(([, list]) => list.length);

  return (
    <div className="page">
      <section className="section">
        <p className="eyebrow">Hey {user.username}</p>
        <h1>Your clubs</h1>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {notice && <div className="alert alert-success" role="status">{notice}</div>}
      </section>

      {pendingEntries.length > 0 && (
        <section className="section card" aria-labelledby="pending-title">
          <h2 id="pending-title">Waiting for your OK</h2>
          <ul className="member-list">
            {pendingEntries.flatMap(([groupId, list]) =>
              list.map(r => {
                const group = groups.find(g => String(g.id) === String(groupId));
                return (
                  <li key={r.id}>
                    <span className="avatar">{initials(r.username)}</span>
                    <div className="grow">
                      <strong>{r.username}</strong> <span className="subtle">wants to join {group ? group.name : 'your group'}</span>
                    </div>
                    <button type="button" className="btn btn-primary" onClick={() => decide(groupId, r, 'approve')}>Approve</button>
                    <button type="button" className="btn btn-secondary" onClick={() => decide(groupId, r, 'deny')}>Decline</button>
                  </li>
                );
              })
            )}
          </ul>
        </section>
      )}

      <section className="section">
        {groups === null ? (
          <div className="group-grid">{[1, 2].map(i => <div key={i} className="skeleton" style={{ height: 180 }} />)}</div>
        ) : groups.length === 0 ? (
          <div className="empty">
            <h2>No clubs yet</h2>
            <p>Start one below, or ask a friend for their invite code.</p>
          </div>
        ) : (
          <div className="group-grid">
            {groups.map(g => (
              <GroupCard
                key={g.id}
                group={g}
                statusLabels={STATUS_LABELS}
                onOpen={() => navigate(`/session/${g.active_session_id}`)}
                onStart={opts => startSession(g, opts)}
                onCopyInvite={() => copyInvite(g)}
                onError={setError}
              />
            ))}
          </div>
        )}
      </section>

      <section className="section two-col">
        <form className="card" onSubmit={createGroup}>
          <h2>Start a club</h2>
          <div className="field">
            <label htmlFor="group-name">Club name</label>
            <input id="group-name" type="text" value={newName} onChange={e => setNewName(e.target.value)} placeholder="Friday Night Picks" maxLength={50} />
          </div>
          <div className="field">
            <span className="subtle">Default watch mode</span>
            <div className="segmented" role="group" aria-label="Default watch mode" style={{ marginTop: 6 }}>
              <button type="button" aria-pressed={newMode === 'solo'} onClick={() => setNewMode('solo')}>Solo Mode</button>
              <button type="button" aria-pressed={newMode === 'party'} onClick={() => setNewMode('party')}>Party Mode</button>
            </div>
          </div>
          <button type="submit" className="btn btn-primary" disabled={newName.trim().length < 2}>Create club</button>
        </form>

        <form className="card" onSubmit={joinGroup}>
          <h2>Join a club</h2>
          <div className="field">
            <label htmlFor="invite-code">Invite code</label>
            <input id="invite-code" type="text" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="A1B2C3D4" maxLength={8} style={{ letterSpacing: '0.15em' }} />
          </div>
          <button type="submit" className="btn btn-secondary" disabled={code.trim().length < 4}>Request to join</button>
        </form>
      </section>
    </div>
  );
}

export default Dashboard;
