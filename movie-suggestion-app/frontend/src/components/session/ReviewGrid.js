import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage, mediaUrl } from '../../api';
import { displayName } from '../../lib/session';
import PostActions from './PostActions';

// A video element with captions, when there are any. Captions show by default and
// can be turned off with the player's own captions button.
export function CaptionedVideo({ src, captions, label }) {
  const [track, setTrack] = useState(null);
  useEffect(() => {
    if (!captions) { setTrack(null); return undefined; }
    const url = URL.createObjectURL(new Blob([captions], { type: 'text/vtt' }));
    setTrack(url);
    return () => URL.revokeObjectURL(url);
  }, [captions]);
  return (
    <video src={src} controls playsInline preload="metadata" aria-label={label} crossOrigin="anonymous">
      {track && <track kind="captions" src={track} srcLang="en" label="Captions" default />}
    </video>
  );
}

// Everyone's video reviews, with captions, and tools to fix your own captions
export default function ReviewGrid({ session, user, onError }) {
  const [reviews, setReviews] = useState([]);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');

  const load = useCallback(() => {
    api.get(`/sessions/${session.id}/reviews`)
      .then(r => setReviews((r.data && r.data.reviews) || []))
      .catch(() => {});
  }, [session.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const saveCaptions = async r => {
    try {
      await api.put(`/sessions/${session.id}/reviews/${r.id}/captions`, { captions: draft });
      setEditing(null);
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not save the captions'));
    }
  };

  if (reviews.length === 0) return null;
  return (
    <section aria-labelledby="reviews-title">
      <h2 id="reviews-title">Reviews ({reviews.length})</h2>
      <div className="review-grid">
        {reviews.map(r => {
          const mine = r.user_id === user.id;
          const name = mine ? 'You' : displayName(r.username);
          return (
            <figure key={r.id} style={{ margin: 0 }}>
              <CaptionedVideo src={mediaUrl(r.video_url)} captions={r.captions} label={`${name}'s video review`} />
              <figcaption className="subtle review-caption-row">
                <span>{name}</span>
                {r.captions_status === 'pending' && <span> · Captions on the way</span>}
                {!r.captions && r.captions_status !== 'pending' && <span> · No captions</span>}
                {mine && <button type="button" className="link-btn" onClick={() => { setEditing(r.id); setDraft(captionText(r.captions)); }}>{r.captions ? 'Edit Captions' : 'Add Captions'}</button>}
                <PostActions
                  kind="review" id={r.id} authorId={r.user_id} authorName={displayName(r.username)} user={user}
                  isLeader={Number(session.is_leader) === 1}
                  onRemove={async () => { await api.delete(`/sessions/${session.id}/reviews/${r.id}`); load(); }}
                  onChanged={load} onError={onError}
                />
              </figcaption>
              {editing === r.id && (
                <div className="stack" style={{ marginTop: 8 }}>
                  <label htmlFor={`cap-${r.id}`} className="subtle">What you say in the video</label>
                  <textarea id={`cap-${r.id}`} rows={4} value={draft} onChange={e => setDraft(e.target.value)} maxLength={4000} />
                  <div className="row">
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => saveCaptions(r)}>Save Captions</button>
                    <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </figure>
          );
        })}
      </div>
    </section>
  );
}

// The words of a WebVTT file without its timings, for editing as plain text
export function captionText(vtt) {
  if (!vtt) return '';
  return String(vtt).split('\n')
    .filter(l => l.trim() && !/^WEBVTT/.test(l) && !/-->/.test(l) && !/^\d+$/.test(l.trim()))
    .join('\n');
}
