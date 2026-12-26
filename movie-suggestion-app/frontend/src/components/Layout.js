import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import api from '../api';
import Icon from './Icons';
import Logo from './Logo';
import { displayName } from '../lib/session';

export function BrandMark({ size = 30 }) {
  return <Logo size={size} />;
}

function Layout({ user, children }) {
  const [unread, setUnread] = useState(0);
  const location = useLocation();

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

  return (
    <div className="app">
      <header className="topnav">
        <Link to="/dashboard" className="brand"><BrandMark /> Reel Society</Link>
        <nav className="topnav-links" aria-label="Main">
          <NavLink to="/dashboard" end>Home</NavLink>
          <Link to="/dashboard#clubs">Clubs</Link>
        </nav>
        <div className="topnav-right">
          <Link to="/notifications" className="icon-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Icon name="bell" size={22} />
            {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
          </Link>
          <Link to="/settings" className="icon-btn" aria-label="Settings">
            <Icon name="settings" size={22} />
          </Link>
          <Link to="/settings" className="account-link" aria-label={`Signed in as ${displayName(user.username)}. Open settings`}>
            <span className="account-dot" aria-hidden="true">{(user.username || '?')[0].toUpperCase()}</span>
            <span className="subtle topnav-name">{displayName(user.username)}</span>
          </Link>
        </div>
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}

export default Layout;
