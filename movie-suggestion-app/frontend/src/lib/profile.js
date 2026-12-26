// Shared profile pieces that tests can import without the router

// TMDB movie genres, the same list the server checks against
export const GENRES = [
  [28, 'Action'], [12, 'Adventure'], [16, 'Animation'], [35, 'Comedy'], [80, 'Crime'], [99, 'Documentary'],
  [18, 'Drama'], [10751, 'Family'], [14, 'Fantasy'], [36, 'History'], [27, 'Horror'], [10402, 'Music'],
  [9648, 'Mystery'], [10749, 'Romance'], [878, 'Science Fiction'], [53, 'Thriller'], [10752, 'War'], [37, 'Western'],
].map(([id, name]) => ({ id, name }));

export function genreName(id) {
  const g = GENRES.find(x => x.id === Number(id));
  return g ? g.name : '';
}

// Movie-style avatars, in the order they're offered
export const AVATARS = [
  { id: 'popcorn', name: 'Popcorn', color: '#E8B04B' },
  { id: 'clapper', name: 'Clapperboard', color: '#5B7CFA' },
  { id: 'reel', name: 'Film Reel', color: '#E05A47' },
  { id: 'ticket', name: 'Ticket', color: '#3FB68B' },
  { id: 'camera', name: 'Camera', color: '#8B6CF0' },
  { id: 'glasses', name: '3D Glasses', color: '#E0679A' },
  { id: 'star', name: 'Star', color: '#F2C94C' },
  { id: 'chair', name: "Director's Chair", color: '#4BA3C7' },
];

// Adds or removes an id from a picked list, never past max
export function toggleLimited(list, id, max) {
  if (list.includes(id)) return list.filter(x => x !== id);
  if (list.length >= max) return list;
  return [...list, id];
}

