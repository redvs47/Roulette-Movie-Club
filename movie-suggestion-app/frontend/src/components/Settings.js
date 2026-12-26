import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api, { errorMessage, legalUrl } from '../api';
import { currentLanguage } from '../lib/i18n';
import { THEMES, applyTheme, savedTheme } from '../lib/theme';
import { LANGUAGES, easyFontOn, savedLanguage, setEasyFont, setLanguage } from '../lib/prefs';
import Feedback from './Feedback';
import PrivacySafety from './PrivacySafety';

const TYPE_LABELS = {
  movie_selected: 'A Movie Was Picked',
  user_watched: 'Someone Watched the Movie',
  review_submitted: 'New Video Reviews',
  chat_message: 'Chat Messages',
  deadline_warning: 'Deadline Warnings',
  missing_review: 'Review Reminders',
  voting_opened: 'Voting Opened',
  watch_time_selected: 'Watch Time Chosen',
  watch_time_reminder: 'Watch Party Reminders',
  pending_member: 'Join Requests (Leaders)',
  member_approved: 'You Were Accepted',
  member_joined: 'New Members',
  member_denied: 'Requests Declined',
  deadline_extended: 'Deadline Extended',
  session_closed: 'Movie Night Closed',
};

function ThemeSwatch({ theme }) {
  const { swatch } = theme;
  const marquee = theme.id.startsWith('marquee');
  const titleFont = marquee
    ? { fontFamily: "'Big Shoulders Display', Impact, sans-serif", fontWeight: 900, textTransform: 'uppercase' }
    : { fontFamily: "'Fraunces', Georgia, serif", fontWeight: 700 };
  return (
    <span className="theme-swatch" aria-hidden="true" style={{ background: swatch.bg, color: swatch.text }}>
      {marquee
        ? <span className="ts-lights" style={{ background: `radial-gradient(circle, ${swatch.highlight} 2px, transparent 2.5px) 0 50% / 12px 5px repeat-x` }} />
        : <span className="ts-lights" style={{ height: 1, background: swatch.text, width: '100%' }} />}
      <span className="ts-title" style={titleFont}>Movie Night</span>
      <span className="ts-row">
        <span className="ts-btn" style={{ background: swatch.button, borderRadius: marquee ? 5 : 1 }} />
        <span className="ts-line" style={{ background: swatch.highlight }} />
      </span>
    </span>
  );
}

function Settings({ user, onUserChange, onLogout }) {
  const location = useLocation();
  const [theme, setTheme] = useState(savedTheme());
  const [easyFont, setEasy] = useState(easyFontOn());
  const [language, setLang] = useState(savedLanguage());
  const [prefs, setPrefs] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    api.get('/notification-preferences').then(r => setPrefs(r.data)).catch(() => setPrefs([]));
  }, []);

  useEffect(() => {
    const id = location.hash.slice(1);
    if ((id === 'notifications' && prefs) || id === 'feedback') {
      const el = document.getElementById(id);
      if (el && el.scrollIntoView) el.scrollIntoView();
    }
  }, [location.hash, prefs]);

  const pickTheme = id => setTheme(applyTheme(id));

  const onThemeKey = (e, index) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = THEMES[(index + step + THEMES.length) % THEMES.length];
    pickTheme(next.id);
    const el = document.getElementById(`theme-${next.id}`);
    if (el) el.focus();
  };

  const togglePref = async (type, enabled) => {
    setPrefs(list => list.map(p => (p.notification_type === type ? { ...p, enabled: enabled ? 1 : 0 } : p)));
    try {
      await api.post('/notification-preferences', { notificationType: type, enabled });
    } catch (err) {
      setError(errorMessage(err, 'Could not save that setting'));
    }
  };

  return (
    <div className="page" style={{ maxWidth: 880 }}>
      <h1>Settings</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {note && <div className="alert" role="status">{note}</div>}

      <section className="settings-section" aria-labelledby="theme-title">
        <h2 id="theme-title">Theme</h2>
        <p className="muted">How Reel Society looks on this device. Your clubs see their own pick.</p>
        <div className="theme-grid" role="radiogroup" aria-labelledby="theme-title">
          {THEMES.map((t, i) => (
            <button
              type="button"
              key={t.id}
              id={`theme-${t.id}`}
              role="radio"
              aria-checked={theme === t.id}
              tabIndex={theme === t.id ? 0 : -1}
              className="theme-option"
              onClick={() => pickTheme(t.id)}
              onKeyDown={e => onThemeKey(e, i)}
            >
              <ThemeSwatch theme={t} />
              <span className="theme-name">{t.label}{theme === t.id && <span className="pill accent">In Use</span>}</span>
              <span className="theme-note">{t.note}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section" aria-labelledby="reading-title">
        <h2 id="reading-title">Reading and Language</h2>
        <div className="settings-row">
          <span><strong>Easy-to-Read Font</strong><br /><span className="muted">Atkinson Hyperlegible, a font made to be clear for everyone, including people with dyslexia or low vision.</span></span>
          <label className="toggle" aria-label="Easy-to-Read Font">
            <input type="checkbox" checked={easyFont} onChange={e => { setEasy(e.target.checked); setEasyFont(e.target.checked); }} />
            <span />
          </label>
        </div>
        <div className="settings-row">
          <label htmlFor="language"><strong>Language</strong></label>
          <select id="language" value={language} onChange={e => { setLang(e.target.value); setLanguage(e.target.value); window.location.reload(); }}>
            {LANGUAGES.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </div>
        <div className="settings-row">
          <span>New here, or want a refresher?</span>
          <Link to="/tour" state={{ from: '/settings' }} className="btn btn-secondary btn-sm">Take the Quick Tour</Link>
        </div>
      </section>

      <section className="settings-section" id="notifications" aria-labelledby="notif-title">
        <h2 id="notif-title">Notifications</h2>
        <p className="muted">Choose what you hear about. You can also mute a whole club from its card.</p>
        {prefs === null ? (
          <div className="loading-screen" style={{ minHeight: 120 }}><div className="spinner" /></div>
        ) : (
          <ul className="member-list">
            {prefs.map(p => (
              <li key={p.notification_type}>
                <span className="grow">{TYPE_LABELS[p.notification_type] || p.notification_type}</span>
                <label className="toggle" aria-label={TYPE_LABELS[p.notification_type] || p.notification_type}>
                  <input type="checkbox" checked={Boolean(p.enabled)} onChange={e => togglePref(p.notification_type, e.target.checked)} />
                  <span />
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="settings-section" aria-labelledby="about-title">
        <h2 id="about-title">About</h2>
        <div className="settings-row">
          <span>Credits for movie and streaming data</span>
          <Link to="/about" className="btn btn-secondary btn-sm">About Reel Society</Link>
        </div>
        <div className="settings-row">
          <span>How Reel Society handles your information, and the rules for clubs</span>
          <span style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
            <a href={legalUrl('privacy', currentLanguage())} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">Privacy Policy</a>
            <a href={legalUrl('terms', currentLanguage())} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">Terms and Community Rules</a>
          </span>
        </div>
      </section>

      {user && user.is_admin && (
        <section className="settings-section" aria-labelledby="inbox-title">
          <h2 id="inbox-title">Inbox</h2>
          <div className="settings-row">
            <span>Reports from clubs and Send Feedback messages. Only you see this.</span>
            <Link to="/admin" className="btn btn-secondary btn-sm">Open Inbox</Link>
          </div>
        </section>
      )}

      <PrivacySafety user={user} onUserChange={onUserChange} onLogout={onLogout} onNote={setNote} onError={setError} />

      <section className="settings-section" id="feedback" aria-labelledby="feedback-title">
        <h2 id="feedback-title">Send Feedback</h2>
        <p className="muted">Found a bug, or have an idea? It goes straight to the people who run Reel Society.</p>
        <Feedback />
      </section>

      <section className="settings-section" aria-labelledby="account-title">
        <h2 id="account-title">Account</h2>
        <div className="settings-row">
          <span>Signed in as <strong>{user.username}</strong>{user.email ? <span className="muted"> · {user.email}</span> : null}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { if (window.confirm('Log out of Reel Society?')) onLogout(); }}>Log Out</button>
        </div>
      </section>
    </div>
  );
}

export default Settings;
