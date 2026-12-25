import { clubArt, CLUB_ART, featuredNight, homeLine } from '../session';

test('club art is stable for a name and uses two-letter initials', () => {
  const a = clubArt('Friday Night Picks');
  expect(clubArt('Friday Night Picks')).toEqual(a);
  expect(a.letters).toBe('FN');
  expect(CLUB_ART.map(c => c[0])).toContain(a.from);
  expect(clubArt('Anime').letters).toBe('AN');
});

test('the home banner features a picked movie you still need to watch', () => {
  const active = [
    { session_id: 1, status: 'collecting_suggestions', movie_title: null },
    { session_id: 2, status: 'watching', movie_title: 'Heat', me_watched: true },
    { session_id: 3, status: 'watching', movie_title: 'Alien', me_watched: false },
  ];
  expect(featuredNight(active).session_id).toBe(3);
  expect(featuredNight([active[1]]).session_id).toBe(2);
  // With nothing picked yet, the wheel that's waiting gets the banner
  expect(featuredNight([active[0]]).session_id).toBe(1);
  expect(featuredNight([])).toBeNull();
});

test('home lines say where each movie night stands', () => {
  const now = new Date('2026-12-25T12:00:00Z');
  expect(homeLine({ status: 'collecting_suggestions', suggestion_count: 2, member_count: 4 }, now)).toBe('Suggesting · 2 of 4 in');
  expect(homeLine({ status: 'voting' }, now)).toBe('Voting on a time');
  expect(homeLine({ status: 'watching', deadline_date: '2026-12-30T12:00:00Z' }, now)).toBe('Watching · 5 days left');
});
