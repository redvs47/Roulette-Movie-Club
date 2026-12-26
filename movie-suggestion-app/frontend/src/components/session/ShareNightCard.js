import { useState } from 'react';
import api, { errorMessage } from '../../api';
import { drawClubCard, shareCanvas } from '../../lib/shareCards';

// After a movie night is watched, the club can share a card in its own design
// (Ticket Stubs or Poster). Names are what each member chose to show.
export default function ShareNightCard({ session, onError }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const make = async () => {
    setBusy(true);
    setNote('');
    try {
      const r = await api.get(`/sessions/${session.id}/ratings`);
      const ratings = r.data.locked ? [] : r.data.ratings.map(x => ({ username: x.username, stars: x.stars, review: x.review }));
      const canvas = await drawClubCard(session.club_layout === 'stubs' ? 'stubs' : 'poster', {
        club: session.group_name,
        title: session.selected_movie_title,
        year: session.release_year,
        posterPath: session.poster_path,
        date: session.scheduled_watch_time || session.deadline_date || session.created_at,
        pickedBy: session.picked_by,
        average: r.data.average,
        ratings,
      });
      const safe = String(session.selected_movie_title || 'movie-night').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      const how = await shareCanvas(canvas, `${safe}-reel-society.png`, `${session.group_name} watched ${session.selected_movie_title}`);
      if (how === 'downloaded') setNote('The card was saved as a picture.');
    } catch (err) {
      onError(errorMessage(err, 'Could not make the card'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack" aria-labelledby="share-card-title">
      <h2 id="share-card-title" style={{ margin: 0 }}>Share the Night</h2>
      <p className="subtle" style={{ margin: 0 }}>
        A {session.club_layout === 'stubs' ? 'ticket stub' : 'poster'} card with the club's stars and reviews, in your club's design.
      </p>
      <div><button type="button" className="btn" onClick={make} disabled={busy}>{busy ? 'Making…' : 'Make the Club Card'}</button></div>
      {note && <p className="subtle" role="status" style={{ margin: 0 }}>{note}</p>}
    </section>
  );
}
