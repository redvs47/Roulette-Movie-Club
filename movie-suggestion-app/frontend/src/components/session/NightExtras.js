import { useCallback, useEffect, useRef, useState } from 'react';
import api, { errorMessage } from '../../api';
import Stars from '../Stars';
import QRCode from 'qrcode';

const GUESSES = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

// Predict the Score: guess the club's average before you watch
export function PredictScore({ session, onError }) {
  const [p, setP] = useState(null);
  const load = useCallback(() => {
    api.get(`/sessions/${session.id}/predictions`).then(r => setP(r.data)).catch(() => {});
  }, [session.id]);
  useEffect(() => { load(); }, [load, session.status]);

  const guess = async g => {
    try {
      await api.put(`/sessions/${session.id}/prediction`, { guess: g });
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not save your guess'));
    }
  };

  if (!p || (!p.can_guess && p.mine == null && !p.revealed)) return null;
  return (
    <section className="card stack" aria-labelledby="predict-title">
      <h2 id="predict-title" style={{ margin: 0 }}>Predict the Score</h2>
      {p.revealed ? (
        <>
          <p style={{ margin: 0 }}>The club gave it <strong>{p.average}</strong> stars.</p>
          {p.results.length > 0 ? (
            <ul className="rating-list">
              {p.results.map(r => (
                <li key={r.user_id}>
                  <strong>{r.username}</strong> guessed {r.guess}, off by {r.off_by}{r.winner ? ' · Closest guess' : ''}
                </li>
              ))}
            </ul>
          ) : <p className="subtle" style={{ margin: 0 }}>Nobody made a guess this time.</p>}
        </>
      ) : (
        <>
          <p className="subtle" style={{ margin: 0 }}>
            {p.can_guess ? 'Before you watch, guess how many stars the club will give it on average. The closest guess wins bragging rights.' : 'Your guess is in. Results show once everyone has rated it.'}
          </p>
          {p.can_guess && (
            <div className="genre-chips" role="group" aria-label="Your guess in stars">
              {GUESSES.map(g => (
                <button key={g} type="button" className={`chip${p.mine === g ? ' on' : ''}`} aria-pressed={p.mine === g} onClick={() => guess(g)}>★ {g}</button>
              ))}
            </div>
          )}
          {p.mine != null && <p className="subtle" style={{ margin: 0 }}>You guessed <Stars value={p.mine} size={12} /> {p.mine}. {p.guesses} {p.guesses === 1 ? 'guess' : 'guesses'} so far.</p>}
        </>
      )}
    </section>
  );
}

// Hot Take: one quick poll per movie night, next to the discussion
export function HotTake({ session, onError }) {
  const [t, setT] = useState(null);
  const [custom, setCustom] = useState({ question: '', optionA: 'Yes', optionB: 'No' });
  const load = useCallback(() => {
    api.get(`/sessions/${session.id}/hot-take`).then(r => setT(r.data)).catch(() => {});
  }, [session.id]);
  useEffect(() => { load(); }, [load]);

  const create = async body => {
    try {
      await api.put(`/sessions/${session.id}/hot-take`, body);
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not add the hot take'));
    }
  };
  const vote = async choice => {
    try {
      await api.post(`/sessions/${session.id}/hot-take/vote`, { choice });
      load();
    } catch (err) {
      onError(errorMessage(err, 'Could not save your vote'));
    }
  };

  if (!t || t.locked) return null;
  if (!t.take) {
    return (
      <section className="card stack" aria-labelledby="hot-title">
        <h2 id="hot-title" style={{ margin: 0 }}>Hot Take</h2>
        <p className="subtle" style={{ margin: 0 }}>Ask the club one quick question about the movie.</p>
        <div className="genre-chips">
          {t.presets.map(pr => (
            <button key={pr.question} type="button" className="chip" onClick={() => create({ question: pr.question, optionA: pr.option_a, optionB: pr.option_b })}>{pr.question}</button>
          ))}
        </div>
        <form className="stack" onSubmit={e => { e.preventDefault(); create(custom); }}>
          <label htmlFor="hot-q" className="subtle">Or ask your own</label>
          <input id="hot-q" type="text" maxLength={120} value={custom.question} onChange={e => setCustom({ ...custom, question: e.target.value })} placeholder="Was the twist worth it?" />
          <div className="row" style={{ gap: 8 }}>
            <label className="visually-hidden" htmlFor="hot-a">First answer</label>
            <input id="hot-a" type="text" maxLength={30} value={custom.optionA} onChange={e => setCustom({ ...custom, optionA: e.target.value })} />
            <label className="visually-hidden" htmlFor="hot-b">Second answer</label>
            <input id="hot-b" type="text" maxLength={30} value={custom.optionB} onChange={e => setCustom({ ...custom, optionB: e.target.value })} />
            <button type="submit" className="btn btn-sm" disabled={custom.question.trim().length < 3}>Ask</button>
          </div>
        </form>
      </section>
    );
  }
  const total = t.results ? t.results.a + t.results.b : 0;
  const pct = n => (total ? Math.round((n / total) * 100) : 0);
  return (
    <section className="card stack" aria-labelledby="hot-title">
      <span className="eyebrow">Hot Take</span>
      <h2 id="hot-title" style={{ margin: 0 }}>{t.take.question}</h2>
      <div className="hot-options">
        {[['a', t.take.option_a], ['b', t.take.option_b]].map(([k, label]) => (
          <button key={k} type="button" className={`hot-option${t.mine === k ? ' on' : ''}`} aria-pressed={t.mine === k} onClick={() => vote(k)}>
            <span>{label}</span>
            {t.results && <span className="hot-pct">{pct(t.results[k])}%</span>}
            {t.results && <i style={{ width: `${pct(t.results[k])}%` }} aria-hidden="true" />}
          </button>
        ))}
      </div>
      <p className="subtle" style={{ margin: 0 }}>{t.results ? `${total} ${total === 1 ? 'vote' : 'votes'}` : 'Vote to see how the club answered.'}</p>
    </section>
  );
}

// Press Play Together: a shared 3-2-1 so everyone starts the movie at once
export function PlayTogether({ session, onError }) {
  const [state, setState] = useState(null);
  const [now, setNow] = useState(Date.now());
  const offset = useRef(0);
  const reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const apply = data => {
    offset.current = new Date(data.server_now).getTime() - Date.now();
    setState(data);
  };
  const load = useCallback(() => {
    api.get(`/sessions/${session.id}/play-together`).then(r => apply(r.data)).catch(() => {});
  }, [session.id]);
  useEffect(() => {
    load();
    const poll = setInterval(load, 3000);
    return () => clearInterval(poll);
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  const start = async () => {
    try {
      const r = await api.post(`/sessions/${session.id}/play-together`);
      apply(r.data);
    } catch (err) {
      onError(errorMessage(err, 'Could not start the countdown'));
    }
  };

  const at = state && state.play_at ? new Date(state.play_at).getTime() : null;
  const left = at ? Math.ceil((at - (now + offset.current)) / 1000) : null;
  const counting = left != null && left > 0;
  const go = left != null && left <= 0 && left > -15;
  return (
    <section className="card stack center" aria-labelledby="play-title">
      <h2 id="play-title" style={{ margin: 0 }}>Press Play Together</h2>
      {counting ? (
        <>
          <div className={`play-count${reduced ? '' : ' pulse'}`} role="timer" aria-live="assertive">{left}</div>
          <p className="subtle" style={{ margin: 0 }}>{state.started_by ? `${state.started_by} started the countdown. ` : ''}Get your movie ready and press play at zero.</p>
        </>
      ) : go ? (
        <div className="play-count go" role="status" aria-live="assertive">Press Play!</div>
      ) : (
        <>
          <p className="subtle" style={{ margin: 0 }}>When everyone's ready, start a countdown. Everyone in the club sees the same 10 seconds, so you all start at once.</p>
          <div><button type="button" className="btn btn-primary" onClick={start}>Start the Countdown</button></div>
        </>
      )}
    </section>
  );
}

// Guest Pass: the leader invites a friend to this one movie night
export function GuestPass({ session, onError }) {
  const [guests, setGuests] = useState([]);
  const [pass, setPass] = useState(null);
  const [qr, setQr] = useState(null);
  const load = useCallback(() => {
    api.get(`/sessions/${session.id}/guests`).then(r => setGuests(r.data)).catch(() => {});
  }, [session.id]);
  useEffect(() => { load(); }, [load]);

  const make = async () => {
    try {
      const r = await api.post(`/sessions/${session.id}/guest-pass`);
      setPass(r.data);
      setQr(await QRCode.toDataURL(r.data.url, { margin: 1, width: 220 }));
    } catch (err) {
      onError(errorMessage(err, 'Could not make a guest pass'));
    }
  };
  const share = async () => {
    const text = `Join our movie night on Reel Society: ${pass.url}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Movie night guest pass', text, url: pass.url }); return; } catch { /* fall back to copy */ }
    }
    try { await navigator.clipboard.writeText(pass.url); } catch { /* the link is shown on screen */ }
  };
  const remove = async id => {
    await api.delete(`/sessions/${session.id}/guests/${id}`).catch(() => {});
    load();
  };

  return (
    <section className="card stack" aria-labelledby="guest-title">
      <h2 id="guest-title" style={{ margin: 0 }}>Guest Pass</h2>
      <p className="subtle" style={{ margin: 0 }}>Invite a friend to just this movie night. They can watch, review and join the discussion, without joining the club. Each pass works once, for 14 days.</p>
      {guests.length > 0 && (
        <ul className="rating-list">
          {guests.map(g => <li key={g.user_id}>{g.username} <button type="button" className="link-btn subtle" onClick={() => remove(g.user_id)}>Remove</button></li>)}
        </ul>
      )}
      {pass ? (
        <div className="stack center">
          {qr && <img src={qr} alt="QR code for the guest pass" width={180} height={180} />}
          <code className="invite-link">{pass.url}</code>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={share}>Share the Pass</button>
            <button type="button" className="btn" onClick={() => { setPass(null); setQr(null); }}>Done</button>
          </div>
        </div>
      ) : <div><button type="button" className="btn" onClick={make}>Make a Guest Pass</button></div>}
    </section>
  );
}
