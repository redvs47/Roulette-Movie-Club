import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../../api';
import Stars from '../Stars';

const REVIEW_MAX = 2000;

// Rate the movie with stars and a written review, and read everyone else's
export default function RatingPanel({ sessionId, userId, onError }) {
  const [data, setData] = useState(null);
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/sessions/${sessionId}/ratings`);
      setData(r.data);
      if (r.data.mine) {
        setStars(r.data.mine.stars);
        setReview(r.data.mine.review || '');
      }
    } catch (err) {
      onError(errorMessage(err, 'Could not load ratings'));
    }
  }, [sessionId, onError]);

  useEffect(() => { load(); }, [load]);

  const save = async e => {
    e.preventDefault();
    if (!stars) return;
    setSaving(true);
    try {
      await api.put(`/sessions/${sessionId}/rating`, { stars, review });
      setEditing(false);
      setNote('Saved');
      await load();
    } catch (err) {
      onError(errorMessage(err, 'Could not save your rating'));
    } finally {
      setSaving(false);
    }
  };

  if (!data) return null;
  const showForm = !data.mine || editing;
  const others = data.ratings.filter(r => r.user_id !== userId);

  return (
    <section className="card" aria-labelledby="rating-title">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 id="rating-title">Rate This Movie</h2>
        {data.count > 0 && (
          <span className="subtle"><Stars value={data.average} size={14} /> {data.average} from {data.count} {data.count === 1 ? 'rating' : 'ratings'}</span>
        )}
      </div>

      {showForm ? (
        <form className="stack" onSubmit={save}>
          <Stars value={stars} onChange={setStars} size={30} label="Your rating" />
          <div className="field">
            <label htmlFor="review-text">Your Review</label>
            <textarea id="review-text" rows={4} maxLength={REVIEW_MAX} value={review} onChange={e => setReview(e.target.value)}
              placeholder="What did you think? A line is plenty." />
            <span className="subtle">{review.length} of {REVIEW_MAX}</span>
          </div>
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={!stars || saving}>{saving ? 'Saving…' : 'Save Rating'}</button>
            {editing && <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
        </form>
      ) : (
        <div className="rating-mine">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span><strong>You</strong> <Stars value={data.mine.stars} /></span>
            <button type="button" className="btn btn-sm" onClick={() => { setEditing(true); setNote(''); }}>Edit</button>
          </div>
          {data.mine.review && <p className="review-text">{data.mine.review}</p>}
          {note && <p className="subtle" role="status">{note}</p>}
        </div>
      )}

      {data.locked && data.count > 0 && <p className="subtle">Mark it as watched to read everyone's reviews.</p>}
      {!data.locked && (
        <ul className="rating-list">
          {others.map(r => (
            <li key={r.user_id}>
              <span><strong>{r.username}</strong> <Stars value={r.stars} size={14} /></span>
              {r.review && <p className="review-text">{r.review}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
