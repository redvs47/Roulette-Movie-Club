import { dateLocale } from '../../lib/i18n';
import Avatar from '../Avatar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import api, { errorMessage, mediaUrl } from '../../api';
import { normalizeChat, normalizeReviews, MAX_REVIEW_SECONDS, formatSeconds, displayName } from '../../lib/session';
import ReviewPanel, { readDuration } from './ReviewPanel';
import { CaptionedVideo, captionText } from './ReviewGrid';
import PostActions from './PostActions';
import { HotTake } from './NightExtras';

function parseTime(value) {
  // SQLite returns "YYYY-MM-DD HH:MM:SS" in UTC
  return new Date(/Z$|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(' ', 'T')}Z`);
}

function Chat({ session, user, unlocked, canReview, needsWatchFirst, onReviewTab, onReviewed }) {
  const [messages, setMessages] = useState([]);
  const [reviewCount, setReviewCount] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);
  const scrollRef = useRef(null);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/sessions/${session.id}/chat`, { params: { after: lastId.current } });
      const { messages: fresh } = normalizeChat(r.data);
      if (fresh.length) {
        lastId.current = fresh[fresh.length - 1].id;
        setMessages(list => [...list, ...fresh.filter(m => !list.some(x => x.id === m.id))]);
      }
    } catch {
      // keep the current thread; the next poll will retry
    }
  }, [session.id]);

  useEffect(() => {
    if (!unlocked) {
      api.get(`/sessions/${session.id}/reviews`).then(r => setReviewCount(normalizeReviews(r.data).reviewCount)).catch(() => {});
      return undefined;
    }
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [unlocked, load, session.id]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length]);

  if (!unlocked) {
    // Blurred until you've seen it and sent your video review, which becomes your
    // first message. The server sends no messages while it's locked, so the blur
    // only covers shapes.
    return (
      <div className="chat-locked">
        <div className="chat-blur" aria-hidden="true">
          <span className="ghost video" /><span className="ghost" style={{ width: '45%' }} />
          <span className="ghost mine" style={{ width: '55%' }} /><span className="ghost video mine" />
          <span className="ghost" style={{ width: '35%' }} />
        </div>
        <div className="card center chat-lock-card">
          <div style={{ fontSize: 36 }} aria-hidden="true">🔒</div>
          <h2>{canReview ? 'Your Review Opens the Chat' : 'The Chat Opens After You Watch'}</h2>
          <p className="muted">
            {reviewCount > 0 ? `${reviewCount} review${reviewCount === 1 ? ' is' : 's are'} waiting. ` : ''}
            {canReview
              ? "Record a video or voice review. It's your first message in the chat, and then you can hear everyone else's and talk about it."
              : needsWatchFirst
                ? "Once you've watched it, tap I Watched It and send your video or voice review to open the chat."
                : 'The chat opens once the movie is picked and you have watched it.'}
          </p>
          {canReview && <ReviewPanel sessionId={session.id} onSubmitted={onReviewed} onError={setError} />}
          {needsWatchFirst && (
            <button type="button" className="btn btn-primary" onClick={async () => {
              try { await api.post(`/sessions/${session.id}/mark-watched`); onReviewed(); }
              catch (err) { setError(errorMessage(err, 'Could not mark it as watched')); }
            }}>I Watched It</button>
          )}
          {error && <div className="error" role="alert">{error}</div>}
        </div>
      </div>
    );
  }

  const send = async (form, isFile) => {
    setSending(true);
    setError('');
    try {
      const r = await api.post(`/sessions/${session.id}/chat`, form);
      if (!isFile) setText('');
      const msg = r.data.data;
      lastId.current = Math.max(lastId.current, msg.id);
      setMessages(list => [...list, msg]);
    } catch (err) {
      setError(errorMessage(err, 'Message not sent'));
    } finally {
      setSending(false);
    }
  };

  const sendText = e => {
    e.preventDefault();
    if (!text.trim()) return;
    send({ content: text.trim() }, false);
  };

  const sendVideo = async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const duration = await readDuration(file);
    if (duration && duration > MAX_REVIEW_SECONDS + 1) {
      setError(`That video is ${formatSeconds(duration)} long. Videos can be up to 3 minutes.`);
      return;
    }
    const form = new FormData();
    form.append('video', file, file.name);
    if (duration) form.append('durationSeconds', String(duration));
    send(form, true);
  };

  let lastDay = '';

  return (
    <div className="stack" style={{ gap: 'var(--sp-5)' }}>
      <HotTake session={session} onError={setError} />

      <section className="chat" aria-label={`${session.group_name} chat`}>
        <div className="chat-scroll" ref={scrollRef}>
          {messages.length === 0 && <div className="timestamp">No messages yet. Say something about the movie.</div>}
          {messages.map(m => {
            const mine = m.user_id === user.id;
            const when = parseTime(m.created_at);
            const day = when.toDateString();
            const showDay = day !== lastDay;
            lastDay = day;
            return (
              <React.Fragment key={m.id}>
                {showDay && <div className="timestamp">{when.toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' })}</div>}
                {m.is_review ? (
                  <ReviewMessage m={m} mine={mine} session={session} user={user} onError={setError}
                    onChanged={() => { lastId.current = 0; setMessages([]); load(); }} />
                ) : (
                <div className={`msg ${mine ? 'mine' : ''}`}>
                  {!mine && <span className="sender"><Avatar avatar={m.avatar} name={displayName(m.username)} size={20} /> {displayName(m.username)}</span>}
                  <PostActions
                    kind="chat" id={m.id} authorId={m.user_id} authorName={displayName(m.username)} user={user}
                    isLeader={Number(session.is_leader) === 1}
                    onRemove={async () => { await api.delete(`/sessions/${session.id}/chat/${m.id}`); setMessages(list => list.filter(x => x.id !== m.id)); }}
                    onChanged={() => { lastId.current = 0; setMessages([]); load(); }}
                    onError={setError}
                  />
                  {m.message_type === 'video' ? (
                    <div className="bubble video">
                      <video src={mediaUrl(m.video_url)} controls playsInline preload="metadata" />
                    </div>
                  ) : (
                    <div className="bubble" title={when.toLocaleTimeString(dateLocale())}>{m.content}</div>
                  )}
                </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
        {session.status === 'closed' ? (
          <div className="composer"><span className="subtle">This movie night is closed.</span></div>
        ) : (
          <form className="composer" onSubmit={sendText}>
            <button type="button" className="icon-btn" aria-label="Send a Video" onClick={() => fileRef.current && fileRef.current.click()} disabled={sending}>🎬</button>
            <input ref={fileRef} type="file" accept="video/*" className="visually-hidden" onChange={sendVideo} />
            <label htmlFor="chat-input" className="visually-hidden">Message</label>
            <input id="chat-input" type="text" value={text} onChange={e => setText(e.target.value)} placeholder="Message" maxLength={2000} className="grow" />
            <button type="submit" className="btn btn-primary" disabled={!text.trim() || sending}>Send</button>
          </form>
        )}
        {error && <div className="alert alert-error" style={{ margin: 'var(--sp-3)' }}>{error}</div>}
      </section>
    </div>
  );
}

export default Chat;

// A video review, right in the chat like a video message: who it's from on top,
// and it plays where it is, with captions.
function ReviewMessage({ m, mine, session, user, onError, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const name = displayName(m.username);
  const save = async () => {
    try {
      await api.put(`/sessions/${session.id}/reviews/${m.review_id}/captions`, { captions: draft });
      setEditing(false);
      onChanged();
    } catch (err) {
      onError(errorMessage(err, 'Could not save the captions'));
    }
  };
  return (
    <div className={`msg review-msg ${mine ? 'mine' : ''}`}>
      <div className="review-bubble">
        <div className="review-head">
          <Avatar avatar={m.avatar} name={name} size={26} />
          <span className="review-name">{mine ? (m.message_type === 'voice' ? 'Your Voice Review' : 'Your Video Review') : name}</span>
          <span aria-hidden="true">{m.message_type === 'voice' ? '🎙️' : '🎬'}</span>
          {m.review_id && (
            <PostActions
              kind="review" id={m.review_id} authorId={m.user_id} authorName={name} user={user}
              isLeader={Number(session.is_leader) === 1}
              onRemove={async () => { await api.delete(`/sessions/${session.id}/reviews/${m.review_id}`); onChanged(); }}
              onChanged={onChanged}
              onError={onError}
            />
          )}
        </div>
        {m.message_type === 'voice' ? (
          <div className="voice-review">
            <audio src={mediaUrl(m.video_url)} controls preload="metadata" aria-label={mine ? 'Your voice review' : `${name}'s voice review`} />
            {m.captions && <p className="voice-words">{captionText(m.captions)}</p>}
          </div>
        ) : (
          <CaptionedVideo src={mediaUrl(m.video_url)} captions={m.captions} label={mine ? 'Your video review' : `${name}'s video review`} />
        )}
        {m.captions_status === 'pending' && <div className="subtle review-note">Captions on the way</div>}
        {mine && m.review_id && !editing && (
          <button type="button" className="link-btn review-note" onClick={() => { setDraft(captionText(m.captions)); setEditing(true); }}>
            {m.captions ? 'Edit Captions' : 'Add Captions'}
          </button>
        )}
        {editing && (
          <div className="stack review-note">
            <label className="visually-hidden" htmlFor={`cap-${m.review_id}`}>What you say in the video</label>
            <textarea id={`cap-${m.review_id}`} rows={4} maxLength={4000} value={draft} onChange={e => setDraft(e.target.value)} placeholder="What you say in the video" />
            <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={save}>Save Captions</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
