import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { formatDateTime } from '../lib/session';


function Notifications() {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    api.get('/notifications').then(r => setItems(r.data)).catch(err => {
      setError(errorMessage(err, 'Could not load notifications'));
      setItems([]);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const open = async n => {
    if (!n.is_read) {
      await api.post(`/notifications/${n.id}/read`).catch(() => {});
      setItems(list => list.map(x => (x.id === n.id ? { ...x, is_read: 1 } : x)));
    }
    if (n.session_id) navigate(`/session/${n.session_id}`);
    else if (n.group_id) navigate('/dashboard');
  };

  const readAll = async () => {
    await api.post('/notifications/read-all').catch(() => {});
    setItems(list => (list || []).map(x => ({ ...x, is_read: 1 })));
  };

  const unread = (items || []).filter(n => !n.is_read).length;

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="section-title">
        <h1>Notifications</h1>
        <span className="row" style={{ gap: 8 }}>
          {unread > 0 && <button type="button" className="btn btn-ghost" onClick={readAll}>Mark all read</button>}
          <Link to="/settings#notifications" className="btn btn-ghost">Choose what you hear about</Link>
        </span>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {items === null ? (
          <div className="loading-screen" style={{ minHeight: 200 }}><div className="spinner" /></div>
        ) : items.length === 0 ? (
          <div className="empty">You're all caught up.</div>
        ) : (
          <div className="card tight stack" style={{ gap: 4 }}>
            {items.map(n => (
              <button type="button" key={n.id} className={`notif ${n.is_read ? '' : 'unread'}`} onClick={() => open(n)}>
                {!n.is_read ? <span className="dot" aria-label="Unread" /> : <span style={{ width: 8 }} />}
                <span className="grow">
                  <strong>{n.title}</strong>
                  <span className="muted" style={{ display: 'block' }}>{n.message}</span>
                  <span className="subtle">{formatDateTime(n.created_at && `${n.created_at.replace(' ', 'T')}Z`)}</span>
                </span>
              </button>
            ))}
          </div>
      )}
    </div>
  );
}

export default Notifications;
