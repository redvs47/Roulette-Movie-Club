import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import api, { posterUrl } from '../api';
import { nowWatching, homeLine } from '../lib/session';
import ClubArt from './ClubArt';
import Icon from './Icons';

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true" />;
}

// Shared by the shell and the home screen so both stay in step
export function useHomeData(refreshKey) {
  const [groups, setGroups] = useState(null);
  const [home, setHome] = useState({ active: [], recent: [] });

  useEffect(() => {
    let alive = true;
    api.get('/groups').then(r => alive && setGroups(r.data)).catch(() => alive && setGroups([]));
    api.get('/home').then(r => alive && setHome(r.data)).catch(() => {});
    return () => { alive = false; };
  }, [refreshKey]);

  return { groups, home };
}

function NowBar({ night, hidden }) {
  if (!night || hidden) return null;
  const done = Number(night.watched_count) || 0;
  const total = Number(night.member_count) || 0;
  const thumb = posterUrl(night.poster_path, 'w92');
  return (
    <footer className="now-bar" aria-label="Now watching">
      <div className="now-left">
        {thumb ? <img className="now-thumb" src={thumb} alt="" /> : <span className="now-thumb" aria-hidden="true" />}
        <div className="grow">
          <div className="now-title">{night.movie_title}</div>
          <div className="now-sub">{night.group_name}</div>
        </div>
      </div>
      <div className="now-center">
        <div className="row" style={{ gap: 16, justifyContent: 'center', flexWrap: 'nowrap' }}>
          <span className="now-sub row" style={{ gap: 6, flexWrap: 'nowrap' }}><Icon name="clock" size={14} /> {homeLine(night)}</span>
          <Link className="btn btn-light btn-sm" to={`/session/${night.session_id}`}>Open movie night</Link>
        </div>
        {total > 0 && (
          <div className="now-progress">
            <span>{done}/{total} watched</span>
            <span className="progress" role="progressbar" aria-label="Club progress" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}>
              <span style={{ width: `${Math.round((done / total) * 100)}%` }} />
            </span>
          </div>
        )}
      </div>
      <div className="now-right now-sub">
        <Icon name="users" size={18} /> {night.me_watched ? 'You watched it' : 'You have not watched it yet'}
      </div>
    </footer>
  );
}

function Layout({ user, onLogout, children }) {
  const [unread, setUnread] = useState(0);
  const location = useLocation();
  const { groups, home } = useHomeData(location.pathname);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api.get('/notifications/unread-count')
        .then(r => alive && setUnread(r.data.count))
        .catch(() => {});
    load();
    const timer = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [location.pathname]);

  const night = nowWatching(home.active);
  const onThatNight = night && location.pathname === `/session/${night.session_id}`;
  const activeByGroup = Object.fromEntries((home.active || []).map(a => [a.group_id, a]));
  const bell = (
    <>
      <Icon name="bell" />
      <span>Notifications</span>
      {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
    </>
  );

  return (
    <div className={`shell${night && !onThatNight ? ' has-now-bar' : ''}`}>
      <header className="mobile-bar">
        <Link to="/dashboard" className="brand"><BrandMark /> Roulette Movie Club</Link>
        <nav className="row" aria-label="Account">
          <Link to="/notifications" className="icon-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Icon name="bell" size={22} />
            {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
          </Link>
          <button type="button" className="btn btn-ghost" onClick={onLogout}>Log out</button>
        </nav>
      </header>

      <aside className="sidebar">
        <nav className="side-panel" aria-label="Main">
          <Link to="/dashboard" className="brand side-brand"><BrandMark /> Roulette Movie Club</Link>
          <NavLink to="/dashboard" className="side-link"><Icon name="home" /><span>Home</span></NavLink>
          <NavLink to="/notifications" className="side-link" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>{bell}</NavLink>
        </nav>
        <section className="side-panel side-library" aria-labelledby="library-title">
          <div className="row between" style={{ padding: '4px 8px 4px 12px' }}>
            <h2 id="library-title" className="library-title"><Icon name="library" /> Your clubs</h2>
            <Link to="/dashboard#start" className="icon-btn" aria-label="Start or join a club"><Icon name="plus" size={20} /></Link>
          </div>
          <div className="library-list">
            {groups === null && [1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 56, margin: 8 }} />)}
            {groups && groups.length === 0 && (
              <p className="subtle" style={{ padding: '0 12px' }}>No clubs yet. Start one or join with an invite code.</p>
            )}
            {groups && groups.map(g => {
              const a = activeByGroup[g.id];
              const to = g.active_session_id ? `/session/${g.active_session_id}` : `/dashboard#club-${g.id}`;
              const current = location.pathname === `/session/${g.active_session_id}`;
              return (
                <Link key={g.id} to={to} className={`library-item${current ? ' current' : ''}`} aria-current={current ? 'page' : undefined}>
                  <ClubArt name={g.name} size={48} />
                  <span className="grow">
                    <span className="library-name">{g.name}</span>
                    <span className="library-sub">
                      {Number(g.is_leader) === 1 ? 'Leader' : 'Club'} · {a ? (a.movie_title && a.status !== 'collecting_suggestions' ? a.movie_title : homeLine(a)) : `${g.member_count} member${Number(g.member_count) === 1 ? '' : 's'}`}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </aside>

      <main className="main-panel">
        <div className="main-account">
          <span className="subtle">{user.username}</span>
          <button type="button" className="btn btn-dim btn-sm" onClick={onLogout}>Log out</button>
          <span className="account-dot" aria-hidden="true">{(user.username || '?')[0].toUpperCase()}</span>
        </div>
        {children}
      </main>

      <NowBar night={night} hidden={onThatNight} />
    </div>
  );
}

export default Layout;
