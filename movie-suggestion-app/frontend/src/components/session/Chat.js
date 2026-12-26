import { dateLocale } from '../../lib/i18n';
import Avatar from '../Avatar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import api, { errorMessage, mediaUrl } from '../../api';
import { normalizeChat, normalizeReviews, MAX_REVIEW_SECONDS, formatSeconds, displayName } from '../../lib/session';
import { readDuration } from './ReviewPanel';
import ReviewGrid from './ReviewGrid';
import PostActions from './PostActions';
import { HotTake } from './NightExtras';

function parseTime(value) {
  // SQLite returns "YYYY-MM-DD HH:MM:SS" in UTC
  return new Date(/Z$|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(' ', 'T')}Z`);
}

function Chat({ session, user, unlocked, canReview, needsWatchFirst, onReviewTab }) {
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
    return (
      <div className="card center" style={{ padding: 'var(--sp-7) var(--sp-5)' }}>
        <div style={{ fontSize: 40 }} aria-hidden="true">🔒</div>
        <h2>Reviews and Chat Are Locked</h2>
        <p className="muted">
          {reviewCount > 0 ? `${reviewCount} review${reviewCount === 1 ? ' is' : 's are'} waiting. ` : ''}
          {needsWatchFirst
            ? 'Once you watch it, mark it as watched and send in your video review. Then you can see everyone else\'s and join the discussion.'
            : 'Send in your video review to see everyone else\'s and join the discussion.'}
        </p>
        {canReview && <button type="button" className="btn btn-primary" onClick={onReviewTab}>Record My Review</button>}
        {needsWatchFirst && <button type="button" className="btn" onClick={onReviewTab}>Go to Mark as Watched</button>}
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
      <ReviewGrid session={session} user={user} onError={setError} />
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
                <div className={`msg ${mine ? 'mine' : ''}`}>
                  {!mine && <span className="sender"><Avatar avatar={m.avatar} name={displayName(m.username)} size={20} /> {displayName(m.username)}</span>}
                  {m.is_review ? <span className="review-tag">Video Review</span> : null}
                  {!m.is_review && (
                    <PostActions
                      kind="chat" id={m.id} authorId={m.user_id} authorName={displayName(m.username)} user={user}
                      isLeader={Number(session.is_leader) === 1}
                      onRemove={async () => { await api.delete(`/sessions/${session.id}/chat/${m.id}`); setMessages(list => list.filter(x => x.id !== m.id)); }}
                      onChanged={() => { lastId.current = 0; setMessages([]); load(); }}
                      onError={setError}
                    />
                  )}
                  {m.message_type === 'video' ? (
                    <div className="bubble video">
                      <video src={mediaUrl(m.video_url)} controls playsInline preload="metadata" />
                    </div>
                  ) : (
                    <div className="bubble" title={when.toLocaleTimeString(dateLocale())}>{m.content}</div>
                  )}
                </div>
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
