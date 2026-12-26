import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import { groupsWithPendingRequests, pendingActionPath, normalizeInviteCode, initials, STATUS_LABELS, homeLine, formatDate, featuredNight, timeLeft, displayName } from '../lib/session';
import GroupCard from './GroupCard';
import InviteSheet from './InviteSheet';
import ClubArt from './ClubArt';
import Icon from './Icons';
import ModeOptions from './ModeOptions';
import LayoutOptions from './LayoutOptions';

const STATUS_PILL = {
  collecting_suggestions: ['warning', 'Suggesting'],
  voting: ['accent', 'Voting'],
  watching: ['accent', 'Watching'],
};

function Banner({ night, groups, onStartFirst }) {
  if (!night) {
    return (
      <section className="banner banner-empty" aria-label="Your Next Movie Night">
        <div className="banner-shade" />
        <div className="banner-inner">
          <div className="banner-text">
            <div className="bulbs" aria-hidden="true" />
            <p className="banner-eyebrow">{groups && groups.length ? 'No Movie Night Running' : 'Welcome'}</p>
            <h1 className="banner-title">{groups && groups.length ? 'Start the Next Movie Night' : 'Start a Movie Club'}</h1>
            <p className="banner-meta">Everyone suggests one movie, the wheel picks it, and the club watches and reviews it together.</p>
            <div className="banner-actions">
              <button type="button" className="btn btn-primary btn-lg" onClick={onStartFirst}>
                {groups && groups.length ? 'Pick a Club to Start' : 'Create a Club'}
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const picked = night.movie_title && night.status !== 'collecting_suggestions';
  const backdrop = picked ? posterUrl(night.poster_path, 'w780') : null;
  const left = timeLeft(night.deadline_date);
  const done = Number(night.watched_count) || 0;
  const total = Number(night.member_count) || 0;
  const [tone, label] = STATUS_PILL[night.status] || ['', STATUS_LABELS[night.status] || night.status];

  return (
    <section className={`banner${picked ? '' : ' banner-spin'}`} aria-label="Your Movie Night">
      {backdrop && <div className="banner-backdrop" style={{ backgroundImage: `url(${backdrop})` }} />}
      <div className="banner-shade" />
      <div className="banner-inner">
        <div className="banner-text">
          <div className="bulbs" aria-hidden="true" />
          <p className="banner-eyebrow">{night.group_name} · {night.watch_model === 'party' ? 'Party Mode' : 'Solo Mode'}</p>
          <h1 className="banner-title">{picked ? night.movie_title : 'What are we watching?'}</h1>
          <p className="banner-meta">
            {picked
              ? [night.release_year, 'Picked by the wheel'].filter(Boolean).join(' · ')
              : `${night.suggestion_count} of ${total} suggested. The wheel picks one, and nobody can change it after.`}
          </p>
          <div className="banner-status">
            <span className={`pill ${tone}`}>{label}</span>
            {picked && left && <span className="row" style={{ gap: 6 }}><Icon name="clock" size={16} /> {left}</span>}
            {picked && total > 0 && <span>{done} of {total} watched</span>}
          </div>
          <div className="banner-actions">
            <Link className="btn btn-primary btn-lg" to={`/session/${night.session_id}`}>
              <Icon name="play" size={20} /> {picked ? 'Open Movie Night' : night.suggestion_count > 0 ? 'Go to the Wheel' : 'Suggest a Movie'}
            </Link>
          </div>
        </div>
        {picked ? (
          night.poster_path
            ? <img className="banner-poster" src={posterUrl(night.poster_path, 'w500')} alt={`${night.movie_title} poster`} />
            : <div className="banner-poster poster-fallback">{night.movie_title}</div>
        ) : (
          <div className="banner-wheel" aria-hidden="true"><span /></div>
        )}
      </div>
    </section>
  );
}

function ShelfPoster({ item }) {
  if (item.poster_path) return <img className="poster" src={posterUrl(item.poster_path, 'w342')} alt={`${item.movie_title} poster`} loading="lazy" />;
  if (item.movie_title) return <div className="poster poster-fallback">{item.movie_title}</div>;
  return (
    <div className="poster poster-club">
      <ClubArt name={item.group_name} size={72} radius={36} />
      <span>Wheel not spun yet</span>
    </div>
  );
}

function Dashboard({ user }) {
  const navigate = useNavigate();
  const [groups, setGroups] = useState(null);
  const [home, setHome] = useState({ active: [], recent: [] });
  const [pending, setPending] = useState({}); // groupId -> requests
  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState('solo');
  const [newLayout, setNewLayout] = useState('poster');
  const [code, setCode] = useState('');
  const [inviting, setInviting] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadGroups = useCallback(async () => {
    try {
      const [res, homeRes] = await Promise.all([
        api.get('/groups'),
        api.get('/home').catch(() => ({ data: { active: [], recent: [] } })),
      ]);
      setGroups(res.data);
      setHome(homeRes.data);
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
      const res = await api.post('/groups', { name: newName, watchModel: newMode, layout: newLayout });
      setNewName('');
      flash('Club created. Invite people to bring them in.');
      setInviting(res.data);
      loadGroups();
    } catch (err) {
      setError(errorMessage(err, 'Could not create the group'));
    }
  };

  const joinGroup = async e => {
    e.preventDefault();
    try {
      navigate(`/join/${encodeURIComponent(normalizeInviteCode(code))}`);
    } catch (err) {
      setError(errorMessage(err, 'Could not join with that code'));
    }
  };

  const decide = async (groupId, request, action) => {
    try {
      await api.post(pendingActionPath(groupId, request.id, action));
      flash(action === 'approve' ? `${displayName(request.username)} is in.` : `Request from ${displayName(request.username)} declined.`);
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


  const pendingEntries = Object.entries(pending).filter(([, list]) => list.length);

  const featured = featuredNight(home.active);
  const others = home.active.filter(a => !featured || a.session_id !== featured.session_id);
  const activeByGroup = Object.fromEntries(home.active.map(a => [a.group_id, a]));
  const goToClubs = () => {
    const el = document.getElementById(groups && groups.length ? 'clubs' : 'start');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="home">
      <Banner night={featured} groups={groups} onStartFirst={goToClubs} />

      <div className="home-body">
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {notice && <div className="alert alert-success" role="status">{notice}</div>}

        {groups && groups.length > 0 && (
          <nav className="club-chips section" aria-label="Your Clubs">
            {groups.map(g => {
              const a = activeByGroup[g.id];
              const current = featured && featured.group_id === g.id;
              const to = g.active_session_id ? `/session/${g.active_session_id}` : `#club-${g.id}`;
              const body = (
                <>
                  <ClubArt name={g.name} size={32} radius={16} />
                  <span>{g.name}<span className="chip-sub"> · {a ? homeLine(a).split(' · ')[0] : 'No movie night'}</span></span>
                </>
              );
              return g.active_session_id
                ? <Link key={g.id} to={to} className={`club-chip${current ? ' current' : ''}`}>{body}</Link>
                : <a key={g.id} href={to} className="club-chip">{body}</a>;
            })}
          </nav>
        )}

      {pendingEntries.length > 0 && (
        <section className="section" aria-labelledby="pending-title">
          <h2 id="pending-title" className="shelf-title">Waiting for Your OK</h2>
          <ul className="member-list ask-list">
            {pendingEntries.flatMap(([groupId, list]) =>
              list.map(r => {
                const group = groups.find(g => String(g.id) === String(groupId));
                return (
                  <li key={r.id}>
                    <span className="avatar">{initials(r.username)}</span>
                    <div className="grow">
                      <strong>{displayName(r.username)}</strong> <span className="muted">wants to join {group ? group.name : 'your club'}</span>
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

      {others.length > 0 && (
        <section className="section" aria-labelledby="tonight-title">
          <h2 id="tonight-title" className="shelf-title">Other Movie Nights</h2>
          <div className="shelf">
            {others.map(a => {
              const [tone, label] = STATUS_PILL[a.status] || ['', STATUS_LABELS[a.status] || a.status];
              return (
                <Link key={a.session_id} to={`/session/${a.session_id}`} className="shelf-card">
                  <ShelfPoster item={a} />
                  <span className="shelf-name">{a.group_name}</span>
                  <span className="shelf-sub">{a.movie_title && a.status !== 'collecting_suggestions' ? a.movie_title : homeLine(a)}</span>
                  <span className={`pill ${tone}`}>{label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {home.recent.length > 0 && (
        <section className="section" aria-labelledby="recent-title">
          <h2 id="recent-title" className="shelf-title">Past Picks</h2>
          <div className="shelf">
            {home.recent.map(r => (
              <div key={r.session_id} className="shelf-card static">
                <ShelfPoster item={r} />
                <span className="shelf-name">{r.movie_title}</span>
                <span className="shelf-sub">{r.group_name} · {formatDate(r.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section id="clubs" className="section" aria-labelledby="clubs-title">
        <h2 id="clubs-title" className="shelf-title">Your Clubs</h2>
        {groups === null ? (
          <div className="group-grid">{[1, 2].map(i => <div key={i} className="skeleton" style={{ height: 180 }} />)}</div>
        ) : groups.length === 0 ? (
          <div className="empty">
            <h2>No Clubs Yet</h2>
            <p>Start one below, or ask a friend for an invite link.</p>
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
                onInvite={() => setInviting(g)}
                onError={setError}
              />
            ))}
          </div>
        )}
      </section>

      <section id="start" className="section two-col">
        <form className="card" onSubmit={createGroup}>
          <h2>Start a Club</h2>
          <div className="field">
            <label htmlFor="group-name">Club Name</label>
            <input id="group-name" type="text" value={newName} onChange={e => setNewName(e.target.value)} placeholder="Friday Night Picks" maxLength={50} />
          </div>
          <div className="field">
            <span className="subtle">Default Watch Mode</span>
            <div style={{ marginTop: 6 }}>
              <ModeOptions value={newMode} onChange={setNewMode} label="Default Watch Mode" />
            </div>
          </div>
          <div className="field">
            <span className="subtle">Which club page design do you like better?</span>
            <div style={{ marginTop: 6 }}>
              <LayoutOptions value={newLayout} onChange={setNewLayout} />
            </div>
            <span className="subtle" style={{ fontSize: 12 }}>You can change it later from the club page.</span>
          </div>
          <button type="submit" className="btn btn-primary" disabled={newName.trim().length < 2}>Create Club</button>
        </form>

        <form className="card" onSubmit={joinGroup}>
          <h2>Join a Club</h2>
          <p className="muted" style={{ marginTop: 0 }}>Got an invite link? Tap it, or paste it here.</p>
          <div className="field">
            <label htmlFor="invite-link">Invite Link</label>
            <input id="invite-link" type="url" inputMode="url" value={code} onChange={e => setCode(e.target.value)} placeholder="Paste an invite link" maxLength={300} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
          </div>
          <button type="submit" className="btn btn-secondary" disabled={normalizeInviteCode(code).length < 6}>Open Invite</button>
        </form>
      </section>
      </div>
      {inviting && (
        <InviteSheet
          group={inviting}
          onClose={() => setInviting(null)}
          onChanged={next => setGroups(list => (list || []).map(g => (g.id === next.id ? { ...g, ...next } : g)))}
        />
      )}
    </div>
  );
}

export default Dashboard;
