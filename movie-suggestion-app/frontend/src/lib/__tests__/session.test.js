// One test per web bug from the handoff, plus the helpers the new screens use.
// Run with `npm test` in frontend/.
import {
  normalizeReviews,
  normalizeChat,
  suggestionPayload,
  pendingActionPath,
  groupsWithPendingRequests,
  sessionView,
  canSpin,
  groupSlotsByDay,
  leadingSlotIds,
  toLocalInputValue,
  fromLocalInputValue,
  timeLeft,
  revealSequence,
  formatSeconds,
} from '../session';
import { mediaUrl, posterUrl } from '../../api';

describe('handoff bugs', () => {
  test('approve and deny use the real pending-request route', () => {
    expect(pendingActionPath(4, 9, 'approve')).toBe('/groups/4/pending/9/approve');
    expect(pendingActionPath(4, 9, 'deny')).toBe('/groups/4/pending/9/deny');
    expect(() => pendingActionPath(4, 9, 'delete')).toThrow();
  });

  test('pending requests load for groups the user leads, from GET /groups fields', () => {
    const groups = [
      { id: 1, is_leader: 1, pending_count: 2 },
      { id: 2, is_leader: 0, pending_count: 0 },
      { id: 3, is_leader: 1, pending_count: 0 },
    ];
    expect(groupsWithPendingRequests(groups).map(g => g.id)).toEqual([1]);
    expect(groupsWithPendingRequests(undefined)).toEqual([]);
  });

  test('Solo Mode shows the watch date picker and the review form after the pick', () => {
    const session = {
      status: 'watching', watch_model: 'solo', selected_movie_id: 5, is_leader: 0,
      me: { has_suggested: true, has_watched: false, personal_watch_date: null, has_reviewed: false },
    };
    const v = sessionView(session);
    expect(v.needsWatchDate).toBe(true);
    expect(v.canReview).toBe(false);
    expect(v.needsWatchFirst).toBe(true);
    expect(v.chatUnlocked).toBe(false);
    const watched = sessionView({ ...session, me: { ...session.me, has_watched: true } });
    expect(watched.canReview).toBe(true);
    expect(watched.needsWatchFirst).toBe(false);
  });

  test('reviews in { locked, reviews } shape never crash the list', () => {
    expect(normalizeReviews({ locked: true, reviews: [], review_count: 2 })).toEqual({ locked: true, reviews: [], reviewCount: 2 });
    expect(normalizeReviews({ locked: false, reviews: [{ id: 1 }] }).reviews).toHaveLength(1);
    expect(normalizeReviews([{ id: 1 }]).reviews).toHaveLength(1);
    expect(normalizeReviews(null).reviews).toEqual([]);
    expect(normalizeChat({ locked: false, messages: [{ id: 1 }] }).messages).toHaveLength(1);
  });

  test('suggestions send posterPath (not posterUrl) and the TMDB id', () => {
    const movie = { tmdb_id: 949, title: 'Heat', release_year: '1995', poster_path: '/heat.jpg', poster_url: 'https://x/heat.jpg', vote_average: 7.9 };
    const body = suggestionPayload(movie);
    expect(body).toMatchObject({ movieTitle: 'Heat', tmdbId: 949, posterPath: '/heat.jpg', releaseYear: '1995' });
    expect(body).not.toHaveProperty('posterUrl');
    expect(suggestionPayload({ id: 1, title: 'X', release_year: 'N/A' }).releaseYear).toBeNull();
  });

  test('video and poster links are built from the API origin', () => {
    expect(mediaUrl('/media/videos/a.mp4?t=1')).toBe('/media/videos/a.mp4?t=1');
    expect(mediaUrl(null)).toBeNull();
    expect(posterUrl('/heat.jpg', 'w500')).toBe('https://image.tmdb.org/t/p/w500/heat.jpg');
  });
});

describe('session view', () => {
  test('the spin button needs two suggestions while collecting', () => {
    expect(canSpin({ status: 'collecting_suggestions' }, [{}, {}])).toBe(true);
    expect(canSpin({ status: 'collecting_suggestions' }, [{}])).toBe(false);
    expect(canSpin({ status: 'watching' }, [{}, {}])).toBe(false);
  });

  test('chat unlocks only after your own review', () => {
    const base = { status: 'watching', watch_model: 'party', scheduled_watch_time: '2030-01-01T00:00:00Z', selected_movie_id: 1 };
    expect(sessionView({ ...base, me: { has_reviewed: false } }).chatUnlocked).toBe(false);
    expect(sessionView({ ...base, me: { has_reviewed: true } }).chatUnlocked).toBe(true);
    expect(sessionView({ ...base, me: {} }).showCalendar).toBe(true);
  });

  test('the re-spin button follows the server\'s can_respin flag', () => {
    const s = { status: 'watching', watch_model: 'solo', selected_movie_id: 1, is_leader: 1, me: {} };
    expect(sessionView({ ...s, can_respin: true }).canRespin).toBe(true);
    expect(sessionView({ ...s, can_respin: false }).canRespin).toBe(false);
    expect(sessionView(s).canRespin).toBe(false);
  });

  test('only the leader gets the watch mode picker', () => {
    const s = { status: 'collecting_suggestions', me: {} };
    expect(sessionView({ ...s, is_leader: 1 }).canChooseMode).toBe(true);
    expect(sessionView({ ...s, is_leader: 0 }).canChooseMode).toBe(false);
  });
});

describe('voting calendar', () => {
  const slots = [
    { id: 1, proposed_time: '2030-03-02T01:00:00Z', vote_count: 1 },
    { id: 2, proposed_time: '2030-03-01T01:00:00Z', vote_count: 3 },
    { id: 3, proposed_time: '2030-03-01T03:00:00Z', vote_count: 3 },
  ];

  test('slots are grouped by day in time order', () => {
    const days = groupSlotsByDay(slots, 'en-US');
    const flat = days.flatMap(d => d.slots.map(s => s.id));
    expect(flat).toEqual([2, 3, 1]);
  });

  test('ties all show as leading; no votes means no leader', () => {
    expect(leadingSlotIds(slots)).toEqual([2, 3]);
    expect(leadingSlotIds([{ id: 1, vote_count: 0 }])).toEqual([]);
  });

  test('datetime-local values round-trip', () => {
    const iso = new Date(2030, 0, 5, 19, 30).toISOString();
    expect(fromLocalInputValue(toLocalInputValue(iso))).toBe(iso);
    expect(fromLocalInputValue('')).toBeNull();
  });
});

describe('small helpers', () => {
  test('time left reads naturally', () => {
    const now = new Date('2030-01-01T00:00:00Z');
    expect(timeLeft('2030-01-03T00:00:00Z', now)).toBe('2 days left');
    expect(timeLeft('2030-01-01T05:00:00Z', now)).toBe('5 hours left');
    expect(timeLeft('2029-12-31T00:00:00Z', now)).toBe('Deadline passed');
  });

  test('the reveal ends on the picked movie', () => {
    const c = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const seq = revealSequence(c, 2, 2);
    expect(seq[seq.length - 1].id).toBe(2);
    expect(seq.length).toBe(8);
  });

  test('seconds format as m:ss', () => {
    expect(formatSeconds(179)).toBe('2:59');
    expect(formatSeconds(0)).toBe('0:00');
  });
});
