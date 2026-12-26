import { useEffect, useState } from 'react';
import api, { errorMessage, setToken } from '../api';
import Avatar from './Avatar';

// Privacy & Safety on the Profile: who sees your profile, blocked people,
// password and signing out everywhere, Download My Data and Delete Account
export default function PrivacySafety({ user, onUserChange, onLogout, onNote, onError }) {
  const [blocks, setBlocks] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [deleting, setDeleting] = useState(false);
  const [delPw, setDelPw] = useState('');
  const [busy, setBusy] = useState(false);

  const loadBlocks = () => api.get('/me/blocks').then(r => setBlocks(r.data)).catch(() => setBlocks([]));
  useEffect(() => { loadBlocks(); }, []);

  const run = async (fn, fallback) => {
    setBusy(true);
    try { await fn(); } catch (err) { onError(errorMessage(err, fallback)); } finally { setBusy(false); }
  };

  const setVisibility = v => run(async () => {
    await api.put('/me/visibility', { visibility: v });
    onUserChange({ ...user, profile_visibility: v });
  }, 'Could not change who sees your profile');

  const changePassword = e => {
    e.preventDefault();
    run(async () => {
      const r = await api.put('/me/password', { currentPassword: pw.current, newPassword: pw.next });
      localStorage.setItem('token', r.data.token);
      setToken(r.data.token);
      setPw({ current: '', next: '' });
      onNote('Password changed. Your other devices are signed out.');
    }, 'Could not change your password');
  };

  const logoutAll = () => {
    if (!window.confirm('Sign out on every device, including this one?')) return;
    run(async () => { await api.post('/me/logout-all'); onLogout(); }, 'Could not sign out everywhere');
  };

  const download = () => run(async () => {
    const r = await api.get('/me/export');
    const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'reel-society-my-data.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNote('Your data was downloaded. Video links in it work for a limited time.');
  }, 'Could not download your data');

  const deleteAccount = e => {
    e.preventDefault();
    run(async () => {
      await api.delete('/me', { data: { password: delPw } });
      onLogout();
    }, 'Could not delete your account');
  };

  const shareUrl = `${window.location.origin}/u/${encodeURIComponent(user.username)}`;
  return (
    <section className="card stack" aria-labelledby="privacy-title">
      <h2 id="privacy-title" style={{ margin: 0 }}>Privacy &amp; Safety</h2>

      <div className="tastes-block">
        <h3>Who Can See Your Profile</h3>
        <div className="choice-row" role="radiogroup" aria-label="Who can see your profile">
          <label className="choice">
            <input type="radio" name="visibility" checked={user.profile_visibility !== 'link'} onChange={() => setVisibility('club')} disabled={busy} />
            <span><strong>Clubmates only</strong><span className="subtle"> · People in your clubs</span></span>
          </label>
          <label className="choice">
            <input type="radio" name="visibility" checked={user.profile_visibility === 'link'} onChange={() => setVisibility('link')} disabled={busy} />
            <span><strong>Anyone with the link</strong><span className="subtle"> · Signed-in people you share it with</span></span>
          </label>
        </div>
        {user.profile_visibility === 'link' && <p className="subtle">Your profile link: <code>{shareUrl}</code></p>}
      </div>

      <div className="tastes-block">
        <h3>Blocked People</h3>
        {blocks && blocks.length === 0 && <p className="subtle" style={{ margin: 0 }}>You haven't blocked anyone. Use ··· on a message or review to block someone.</p>}
        {blocks && blocks.length > 0 && (
          <ul className="member-list">
            {blocks.map(b => (
              <li key={b.user_id}>
                <Avatar avatar={b.avatar} name={b.username} size={30} />
                <strong className="grow">{b.username}</strong>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(async () => { await api.delete(`/me/blocks/${b.user_id}`); loadBlocks(); }, 'Could not unblock')}>Unblock</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form className="tastes-block stack" onSubmit={changePassword}>
        <h3 style={{ margin: 0 }}>Change Password</h3>
        <div className="field">
          <label htmlFor="pw-current">Current Password</label>
          <input id="pw-current" type="password" autoComplete="current-password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pw-next">New Password</label>
          <input id="pw-next" type="password" autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} />
        </div>
        <div className="row">
          <button type="submit" className="btn" disabled={busy || !pw.current || pw.next.length < 8}>Change Password</button>
          <button type="button" className="btn" disabled={busy} onClick={logoutAll}>Sign Out Everywhere</button>
        </div>
      </form>

      <div className="tastes-block">
        <h3>Download My Data</h3>
        <p className="subtle">A copy of your account, ratings, reviews, chat messages, lists and links to your videos.</p>
        <button type="button" className="btn" disabled={busy} onClick={download}>Download My Data</button>
      </div>

      <div className="tastes-block">
        <h3>Delete Account</h3>
        {!deleting ? (
          <button type="button" className="btn btn-danger" onClick={() => setDeleting(true)}>Delete My Account</button>
        ) : (
          <form className="stack danger-zone" onSubmit={deleteAccount}>
            <p style={{ margin: 0 }}><strong>This can't be undone.</strong> Your account, picture, ratings, reviews, videos, chat messages, favorites and lists are deleted for good.</p>
            <p className="subtle" style={{ margin: 0 }}>Movie nights you were part of stay in your clubs' history, shown as "Former member". Clubs you lead pass to the member who joined earliest, and clubs where you're the only member are deleted.</p>
            <div className="field">
              <label htmlFor="del-pw">Enter your password to confirm</label>
              <input id="del-pw" type="password" autoComplete="current-password" value={delPw} onChange={e => setDelPw(e.target.value)} />
            </div>
            <div className="row">
              <button type="submit" className="btn btn-danger" disabled={busy || !delPw}>Delete My Account for Good</button>
              <button type="button" className="btn" onClick={() => { setDeleting(false); setDelPw(''); }}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
