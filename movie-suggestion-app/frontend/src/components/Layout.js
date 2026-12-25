import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../api';

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true" />;
}

function Layout({ user, onLogout, children }) {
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
    <>
      <header className="topbar">
        <Link to="/dashboard" className="brand"><BrandMark /> Roulette Movie Club</Link>
        <nav className="row" aria-label="Account">
          <Link to="/notifications" className="icon-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <span aria-hidden="true">🔔</span>
            {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
          </Link>
          <span className="subtle">{user.username}</span>
          <button type="button" className="btn btn-ghost" onClick={onLogout}>Log out</button>
        </nav>
      </header>
      <main>{children}</main>
    </>
  );
}

export default Layout;
