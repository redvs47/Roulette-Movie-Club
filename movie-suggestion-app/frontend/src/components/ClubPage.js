import { dateLocale } from '../lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorMessage, posterUrl } from '../api';
import ClubArt from './ClubArt';
import InviteSheet from './InviteSheet';
import LayoutOptions from './LayoutOptions';
import Stars from './Stars';
import Avatar from './Avatar';
import { ClubMembersPanel, HallOfFame, PickHistory, ThemePanel } from './ClubExtras';
import { watchModeInfo } from '../lib/watchModes';
import { countdownParts, serverDate, slotLabel } from '../lib/club';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function Faces({ members, size = 30 }) {
  return (
    <span className="faces" aria-hidden="true">
      {members.slice(0, 6).map(m => <Avatar key={m.id} avatar={m.avatar} name={m.username} size={size} className="face" />)}
    </span>
  );
}

// A club's own page, in the design its leader picked
export default function ClubPage() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [invite, setInvite] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [note, setNote] = useState('');
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/groups/${groupId}/page`);
      setPage(r.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Could not load this club'));
    }
  }, [groupId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const setLayout = async layout => {
    setChoosing(false);
    if (!page || layout === page.group.layout) return;
    try {
      await api.put(`/groups/${groupId}/layout`, { layout });
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Could not change the design'));
    }
  };

  if (!page) {
    return <div className="page">{error ? <div className="alert alert-error" role="alert">{error}</div> : <p className="muted">Loading…</p>}</div>;
  }

  const g = page.group;
  const a = page.active;
  const isLeader = Number(g.is_leader) === 1;
  const names = page.members.map(m => m.username);
  const membersLine = `${names.length} member${names.length === 1 ? '' : 's'} · ${watchModeInfo(a ? a.watch_model : g.default_watch_model).name}`;
  const target = a && (serverDate(a.scheduled_watch_time) || (a.status === 'watching' ? serverDate(a.deadline_date) : null));

  let action;
  if (!a) {
    action = !isLeader
      ? { label: 'Waiting for the Leader to Start' }
      : names.length < 2
        ? { label: 'Needs 2 Members to Start' }
        : { label: 'Start a Movie Night', go: () => navigate(`/dashboard#club-${g.id}`) };
  } else {
    const go = () => navigate(`/session/${a.id}`);
    action = a.status === 'collecting_suggestions'
      ? { label: a.suggestion_count > 0 ? 'Suggest a Movie' : 'Be the First to Suggest', go }
      : a.status === 'voting' ? { label: 'Vote on a Time', go } : { label: 'Open Movie Night', go };
  }
  const nightLine = a && (a.status === 'collecting_suggestions'
    ? `${watchModeInfo(a.watch_model).name} · ${a.suggestion_count} of ${names.length} suggested, then the wheel picks`
    : a.status === 'voting'
      ? `${watchModeInfo(a.watch_model).name} · ${a.voter_count} of ${names.length} voted on a time`
      : `${watchModeInfo(a.watch_model).name} · ${a.watched_count} of ${names.length} watched`);
  const year = page.year;

  const tools = (
    <div className="row club-tools">
      {isLeader && <button type="button" className="btn btn-sm" onClick={() => setInvite(true)}>Invite Friends</button>}
      {isLeader && <button type="button" className="btn btn-sm" aria-expanded={choosing} onClick={() => setChoosing(c => !c)}>Club Page Design</button>}
      <button type="button" className="btn btn-sm" aria-expanded={showMembers} aria-label="More: members and leaving the club" onClick={() => setShowMembers(v => !v)}>··· Members</button>
    </div>
  );
  const membersPanel = showMembers && (
    <ClubMembersPanel page={page} onChanged={() => load()} onLeft={() => navigate('/dashboard', { replace: true })} onError={setError} />
  );
  const extras = {
    theme: <ThemePanel group={g} active={a} clubGenres={page.favorite_genres} isLeader={isLeader} onChanged={msg => { if (msg) setNote(msg); load(); }} onError={setError} />,
    hall: <HallOfFame hall={page.hall_of_fame} />,
    picks: <PickHistory history={page.pick_history} />,
  };
  const chooser = choosing && (
    <section className="card stack" aria-label="Club Page Design">
      <p className="muted" style={{ margin: 0 }}>Everyone in the club sees the design you pick.</p>
      <LayoutOptions value={g.layout} onChange={setLayout} />
    </section>
  );
  const mainButton = (
    <button type="button" className="btn btn-primary" onClick={action.go} disabled={!action.go}>{action.label}</button>
  );
  const countdown = target && (
    <div className="countdown" role="timer" aria-label={`Time left: ${countdownParts(target).map(([n, u]) => `${Number(n)} ${u.toLowerCase()}`).join(', ')}`}>
      {countdownParts(target).map(([n, u]) => <span key={u}><b>{n}</b><small>{u}</small></span>)}
    </div>
  );
  const slots = a && a.status === 'voting' && (
    a.slots.length === 0 ? <p className="muted">No times added yet. Anyone can add a few.</p> : (
      <ul className="vote-bars">
        {[...a.slots].sort((x, y) => y.vote_count - x.vote_count).slice(0, 3).map(s => {
          const top = Math.max(1, ...a.slots.map(x => x.vote_count));
          return (
            <li key={s.id}>
              <span>{slotLabel(serverDate(s.proposed_time) || new Date(s.proposed_time))}</span>
              <span className="vote-bar"><i style={{ width: `${(s.vote_count / top) * 100}%` }} /></span>
              <span className="subtle">{s.vote_count} vote{s.vote_count === 1 ? '' : 's'}</span>
            </li>
          );
        })}
      </ul>
    )
  );
  const emptyNight = (
    <div className="stack">
      <h2 style={{ margin: 0 }}>No Movie Night Yet</h2>
      <p className="muted" style={{ margin: 0 }}>{isLeader ? 'Start one and everyone can suggest a movie for the wheel.' : 'The leader starts the next one.'}</p>
      <div>{mainButton}</div>
    </div>
  );

  if (g.layout === 'stubs') {
    const board = [`${year.movies} WATCHED`, year.average != null && `AVERAGE ${year.average}`, year.best_picker && `${year.best_picker.username.toUpperCase()} ${year.best_picker.average}`].filter(Boolean);
    return (
      <div className="page club-page club-stubs">
        <header className="row club-stubs-head">
          <ClubArt name={g.name} size={72} />
          <div className="grow">
            <h1>{g.name}</h1>
            <div className="row" style={{ gap: 8 }}><Faces members={page.members} size={26} /><span className="subtle">{membersLine}</span></div>
          </div>
          {tools}
        </header>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {chooser}
        {membersPanel}
        {a ? (
          <section className="now-showing">
            <div className="grow">
              <span className="eyebrow">{a.selected_movie_title ? 'Now Showing' : 'Up Next'}{target ? ` · ${a.scheduled_watch_time ? slotLabel(target) : `Watch by ${target.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })}`}` : ''}</span>
              <h2>{a.selected_movie_title || 'The Wheel Is Open'}</h2>
              <p>{nightLine}</p>
              <button type="button" className="btn ticket-btn" onClick={action.go} disabled={!action.go}>{action.label}</button>
            </div>
            {a.poster_path && <span className="ticket-poster"><img src={posterUrl(a.poster_path, 'w185')} alt="" width={72} height={108} /></span>}
          </section>
        ) : <section className="card">{emptyNight}</section>}
        {note && <p className="sheet-note" role="status">{note}</p>}
        {extras.theme}
        <h2 className="section-label">Box Office</h2>
        <div className="letter-board" role="img" aria-label={board.join(', ')}>
          {board.map((line, i) => (
            <div key={i}>{line.slice(0, 14).split('').map((c, j) => c === ' ' ? <span key={j} className="gap" /> : <span key={j} className="tile">{c}</span>)}</div>
          ))}
        </div>
        <h2 className="section-label">Ticket Stubs</h2>
        {page.history.length === 0 ? <p className="muted">Every movie the club watches gets a stub here, with its stars and a review.</p> : (
          <ul className="stubs">
            {page.history.map(h => {
              const d = serverDate(h.watched_on);
              return (
                <li key={h.session_id}>
                  <Link to={`/session/${h.session_id}`} className="stub">
                    <span className="stub-date"><small>{d ? MONTHS[d.getMonth()] : ''}</small><b>{d ? String(d.getDate()).padStart(2, '0') : '–'}</b></span>
                    {h.poster_path ? <img src={posterUrl(h.poster_path, 'w92')} alt="" width={46} height={69} /> : <span className="poster-blank" />}
                    <span className="stub-info">
                      <strong>{h.movie_title}</strong>
                      <span className="subtle">{h.average != null && <><Stars value={h.average} size={12} /> {h.average} · </>}{h.picked_by && `picked by ${h.picked_by}`}</span>
                      {h.top_review && <em>“{h.top_review.text}” — {h.top_review.username}</em>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {extras.hall}
        {extras.picks}
        {invite && <InviteSheet group={{ ...g, member_count: g.member_count }} onClose={() => setInvite(false)} onChanged={() => load()} />}
      </div>
    );
  }

  const posters = [...(a && a.poster_path ? [{ poster_path: a.poster_path }] : []), ...page.history.filter(h => h.poster_path)];
  const tiles = posters.length ? Array.from({ length: 12 }, (_, i) => posters[i % posters.length]) : [];
  return (
    <div className="club-page club-poster">
      <header className="club-hero">
        <div className="club-collage" aria-hidden="true">
          {tiles.length ? tiles.map((p, i) => <img key={i} src={posterUrl(p.poster_path, 'w342')} alt="" />) : <ClubArt name={g.name} size={1200} radius={0} />}
        </div>
        <div className="club-hero-text">
          <h1>{g.name}</h1>
          <div className="row" style={{ gap: 10 }}><Faces members={page.members} size={34} /><span className="subtle">{membersLine}{g.leader ? ` · Led by ${g.leader}` : ''}</span></div>
        </div>
      </header>
      <div className="page club-body">
        {tools}
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {chooser}
        {membersPanel}
        <div className="club-grid">
          <div className="stack">
            <section className="card">
              {a ? (
                <div className="next-night">
                  {a.poster_path && <img src={posterUrl(a.poster_path, 'w185')} alt="" width={110} height={165} />}
                  <div className="grow stack" style={{ gap: 6 }}>
                    <span className="eyebrow">Next Movie Night</span>
                    <h2 style={{ margin: 0 }}>{a.selected_movie_title || 'The Wheel Is Open'}</h2>
                    <span className="subtle">{a.selected_movie_title ? `Picked by the wheel${a.picked_by ? ` · ${a.picked_by}'s suggestion` : ''}` : nightLine}</span>
                    {countdown}
                    {a.selected_movie_title && <span className="subtle">{nightLine}</span>}
                    {slots}
                    <div className="row">{mainButton}{a.selected_movie_title && <span className="subtle">Reminders go out the day before and an hour before</span>}</div>
                  </div>
                </div>
              ) : emptyNight}
            </section>
            {note && <p className="sheet-note" role="status">{note}</p>}
            {extras.theme}
            <h2 className="section-label">Past Picks</h2>
            {page.history.length === 0 ? <p className="muted">Movies the club watches show up here, with everyone's stars.</p> : (
              <ul className="poster-row">
                {page.history.map(h => (
                  <li key={h.session_id}>
                    <Link to={`/session/${h.session_id}`}>
                      {h.poster_path ? <img src={posterUrl(h.poster_path, 'w185')} alt="" width={132} height={198} /> : <span className="poster-blank" />}
                      <strong>{h.movie_title}</strong>
                      {h.average != null ? <span className="subtle"><Stars value={h.average} size={12} /> {h.average}</span> : <span className="subtle">No ratings</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <aside className="stack">
            <h2 className="section-label">This Year</h2>
            <div className="stat-row">
              <div className="stat"><span className="stat-num">{year.movies}</span><span className="subtle">Movies watched</span></div>
              <div className="stat"><span className="stat-num">{year.average ?? '–'}</span><span className="subtle">Average rating</span></div>
              <div className="stat"><span className="stat-num">{year.best_picker ? year.best_picker.username : '–'}</span><span className="subtle">{year.best_picker ? `Best picks · ${year.best_picker.average}` : 'Best picks'}</span></div>
            </div>
            <Link to="/profile" className="subtle">Your full Year in Review is on your Profile.</Link>
            {extras.hall}
            {extras.picks}
            {page.history.some(h => h.top_review) && (
              <>
                <h2 className="section-label">Latest Reviews</h2>
                <ul className="rating-list">
                  {page.history.filter(h => h.top_review).slice(0, 3).map(h => (
                    <li key={h.session_id}>
                      <em>“{h.top_review.text}”</em>
                      <div className="subtle">{h.top_review.username} on {h.movie_title} · <Stars value={h.top_review.stars} size={12} /></div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
        </div>
      </div>
      {invite && <InviteSheet group={g} onClose={() => setInvite(false)} onChanged={() => load()} />}
    </div>
  );
}
