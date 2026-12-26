import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api';
import { formatDateTime } from '../lib/session';

// The server owner's inbox: reports from clubs and Send Feedback messages.
// Only people listed in ADMIN_USER_IDS on the server can open it.
const KIND = { chat: 'Chat message', review: 'Video review', rating: 'Written review', user: 'Member' };

function Screenshot({ url }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let live = true;
    let made = null;
    api.get(url.replace(/^\/api/, ''), { responseType: 'blob' })
      .then(r => { made = URL.createObjectURL(r.data); if (live) setSrc(made); })
      .catch(() => {});
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [url]);
  return src ? <img src={src} alt="Screenshot sent with the feedback" style={{ maxWidth: '100%', borderRadius: 8 }} /> : null;
}

export default function AdminInbox() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [showDone, setShowDone] = useState(false);

  const load = useCallback(() => {
    api.get('/admin/inbox').then(r => setData(r.data)).catch(err => setError(errorMessage(err, 'Could not load the inbox')));
  }, []);
  useEffect(load, [load]);

  const act = async (fn, done) => {
    setError('');
    setNote('');
    try {
      await fn();
      setNote(done);
      load();
    } catch (err) {
      setError(errorMessage(err, 'That did not work'));
    }
  };
  const setStatus = (kind, id, status) => act(() => api.put(`/admin/${kind}/${id}`, { status }), status === 'done' ? 'Marked done.' : 'Reopened.');
  const removePost = r => {
    if (window.confirm('Remove this post for everyone?')) act(() => api.post(`/admin/reports/${r.id}/remove-post`), 'Post removed.');
  };
  const removeAccount = r => {
    if (window.confirm(`Remove ${r.reported_user}'s account and everything they posted? This can't be undone.`)) {
      act(() => api.post(`/admin/users/${r.target_user_id}/remove`), 'Account removed.');
    }
  };

  if (error && !data) return <div className="page narrow"><div className="alert alert-error" role="alert">{error}</div></div>;
  if (!data) return <div className="loading-screen"><div className="spinner" />Loading…</div>;
  const reports = data.reports.filter(r => showDone || r.status !== 'done');
  const feedback = data.feedback.filter(f => showDone || f.status !== 'done');

  return (
    <div className="page narrow stack">
      <h1>Inbox</h1>
      <p className="muted">Reports from clubs and messages sent with Send Feedback. The Terms promise to look at reports within 24 hours.</p>
      <label className="settings-row">
        <span>Show finished items</span>
        <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />
      </label>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {note && <div className="alert" role="status">{note}</div>}

      <section className="settings-section" aria-labelledby="reports-title">
        <h2 id="reports-title">Reports ({reports.length})</h2>
        {reports.length === 0 && <p className="muted">No open reports.</p>}
        {reports.map(r => (
          <div key={`r${r.id}`} className="card stack">
            <div><b>{KIND[r.kind] || r.kind}</b> by {r.reported_user || 'someone'}{r.club ? ` in ${r.club}` : ''} · <span className="subtle">{formatDateTime(r.created_at)}</span></div>
            {r.reason && <div className="muted">Reason given: {r.reason}</div>}
            {r.gone && <div className="subtle">The post has already been removed.</div>}
            {r.content && <blockquote style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.content}</blockquote>}
            {r.video_url && <video src={r.video_url} controls preload="none" style={{ maxWidth: '100%', borderRadius: 8 }} />}
            <div style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
              {r.kind !== 'user' && !r.gone && <button type="button" className="btn btn-danger btn-sm" onClick={() => removePost(r)}>Remove Post</button>}
              {r.target_user_id && <button type="button" className="btn btn-danger btn-sm" onClick={() => removeAccount(r)}>Remove Account</button>}
              {r.status === 'done'
                ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus('reports', r.id, 'open')}>Reopen</button>
                : <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus('reports', r.id, 'done')}>Mark Done</button>}
            </div>
          </div>
        ))}
      </section>

      <section className="settings-section" aria-labelledby="feedback-inbox-title">
        <h2 id="feedback-inbox-title">Feedback ({feedback.length})</h2>
        {feedback.length === 0 && <p className="muted">No new feedback.</p>}
        {feedback.map(f => (
          <div key={`f${f.id}`} className="card stack">
            <div><b>{f.kind === 'idea' ? 'Idea' : 'Problem'}</b> from {f.username || 'someone'} · <span className="subtle">{formatDateTime(f.created_at)}</span></div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{f.message}</div>
            <div className="subtle">{f.app_version} · {f.device}</div>
            {f.screenshot_url && <Screenshot url={f.screenshot_url} />}
            <div>
              {f.status === 'done'
                ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus('feedback', f.id, 'open')}>Reopen</button>
                : <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus('feedback', f.id, 'done')}>Mark Done</button>}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
