import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { formatDateTime } from '../lib/session';

const TYPE_LABELS = {
  movie_selected: 'A movie was picked',
  user_watched: 'Someone watched the movie',
  review_submitted: 'New video reviews',
  chat_message: 'Chat messages',
  deadline_warning: 'Deadline warnings',
  missing_review: 'Review reminders',
  voting_opened: 'Voting opened',
  watch_time_selected: 'Watch time chosen',
  watch_time_reminder: 'Watch party reminders',
  pending_member: 'Join requests (leaders)',
  member_approved: 'You were accepted',
  member_joined: 'New members',
  member_denied: 'Requests declined',
  deadline_extended: 'Deadline extended',
  session_closed: 'Movie night closed',
};

function Notifications() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('inbox');
  const [items, setItems] = useState(null);
  const [prefs, setPrefs] = useState([]);
  const [error, setError] = useState('');

  const load = () => {
    api.get('/notifications').then(r => setItems(r.data)).catch(err => {
      setError(errorMessage(err, 'Could not load notifications'));
      setItems([]);
    });
  };

  useEffect(() => {
    load();
    api.get('/notification-preferences').then(r => setPrefs(r.data)).catch(() => {});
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

  const togglePref = async (type, enabled) => {
    setPrefs(list => list.map(p => (p.notification_type === type ? { ...p, enabled: enabled ? 1 : 0 } : p)));
    try {
      await api.post('/notification-preferences', { notificationType: type, enabled });
    } catch (err) {
      setError(errorMessage(err, 'Could not save that setting'));
    }
  };

  const unread = (items || []).filter(n => !n.is_read).length;

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="section-title">
        <h1>Notifications</h1>
        {tab === 'inbox' && unread > 0 && <button type="button" className="btn btn-ghost" onClick={readAll}>Mark all read</button>}
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'inbox'} onClick={() => setTab('inbox')}>Inbox{unread ? ` (${unread})` : ''}</button>
        <button role="tab" aria-selected={tab === 'settings'} onClick={() => setTab('settings')}>Settings</button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {tab === 'inbox' ? (
        items === null ? (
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
        )
      ) : (
        <div className="card">
          <p className="muted">Choose what you hear about. You can also mute a whole club from its card.</p>
          <ul className="member-list">
            {prefs.map(p => (
              <li key={p.notification_type}>
                <span className="grow">{TYPE_LABELS[p.notification_type] || p.notification_type}</span>
                <label className="toggle" aria-label={TYPE_LABELS[p.notification_type]}>
                  <input type="checkbox" checked={Boolean(p.enabled)} onChange={e => togglePref(p.notification_type, e.target.checked)} />
                  <span />
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default Notifications;
