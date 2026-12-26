// Pure helpers for the movie night flow. Kept free of React so they can be
// unit tested (see lib/__tests__/session.test.js).
import { dateLocale } from './i18n';

export const STATUS_LABELS = {
  collecting_suggestions: 'Taking suggestions',
  voting: 'Voting on a time',
  watching: 'Watching',
  closed: 'Closed',
};

export const DEADLINE_OPTIONS = [
  { days: 7, label: '1 week' },
  { days: 14, label: '2 weeks' },
  { days: 21, label: '3 weeks' },
];

export const MAX_REVIEW_SECONDS = 180;

// The reviews endpoint returns { locked, reviews }. Older servers returned a
// bare list; accept both so the page never crashes on .map
export function normalizeReviews(data) {
  if (Array.isArray(data)) return { locked: false, reviews: data, reviewCount: data.length };
  if (data && typeof data === 'object') {
    const reviews = Array.isArray(data.reviews) ? data.reviews : [];
    return { locked: Boolean(data.locked), reviews, reviewCount: data.review_count ?? reviews.length };
  }
  return { locked: true, reviews: [], reviewCount: 0 };
}

export function normalizeChat(data) {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return { locked: Boolean(data.locked), messages: Array.isArray(data.messages) ? data.messages : [] };
  }
  return { locked: false, messages: Array.isArray(data) ? data : [] };
}

// The body for POST /sessions/:id/suggestions from a TMDB search result.
// The server stores posterPath (a TMDB path like /abc.jpg), not a full URL.
export function suggestionPayload(movie) {
  return {
    movieTitle: movie.title,
    tmdbId: movie.tmdb_id ?? movie.id,
    posterPath: movie.poster_path || null,
    releaseYear: movie.release_year && movie.release_year !== 'N/A' ? movie.release_year : null,
    voteAverage: movie.vote_average ?? null,
    overview: movie.overview || null,
  };
}

export function pendingActionPath(groupId, pendingId, action) {
  if (!['approve', 'deny'].includes(action)) throw new Error(`Unknown action ${action}`);
  return `/groups/${groupId}/pending/${pendingId}/${action}`;
}

// Groups whose pending requests this user should load: only after groups
// have arrived, and only where they lead and someone is waiting
export function groupsWithPendingRequests(groups) {
  return (groups || []).filter(g => Number(g.is_leader) === 1 && Number(g.pending_count || 0) > 0);
}

// Which panels the session page shows for this person right now
export function sessionView(session) {
  if (!session) return { stage: 'loading' };
  const me = session.me || {};
  const stage = session.status === 'collecting_suggestions' ? 'suggest' : session.status;
  const picked = Boolean(session.selected_movie_id);
  return {
    stage,
    picked,
    canSuggest: stage === 'suggest' && !me.has_suggested,
    canChooseMode: stage === 'suggest' && Number(session.is_leader) === 1,
    needsWatchDate: stage === 'watching' && session.watch_model === 'solo' && !me.personal_watch_date,
    canMarkWatched: stage === 'watching' && !me.has_watched,
    // The discussion opens after you've watched it and sent in your video review
    canReview: stage === 'watching' && Boolean(me.has_watched) && !me.has_reviewed,
    needsWatchFirst: stage === 'watching' && !me.has_watched && !me.has_reviewed,
    chatUnlocked: Boolean(me.has_reviewed),
    showCalendar: picked && (
      (session.watch_model === 'party' && Boolean(session.scheduled_watch_time)) ||
      (session.watch_model === 'solo' && Boolean(me.personal_watch_date))
    ),
    isLeader: Number(session.is_leader) === 1,
    canRespin: Boolean(session.can_respin),
  };
}

export function canSpin(session, suggestions) {
  return Boolean(session) && session.status === 'collecting_suggestions' && (suggestions || []).length >= 2;
}

// Groups Party Mode slots by local day for the calendar view
export function groupSlotsByDay(slots, locale = dateLocale()) {
  const days = new Map();
  [...(slots || [])]
    .sort((a, b) => new Date(a.proposed_time) - new Date(b.proposed_time))
    .forEach(slot => {
      const d = new Date(slot.proposed_time);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (!days.has(key)) {
        days.set(key, {
          key,
          label: d.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' }),
          slots: [],
        });
      }
      days.get(key).slots.push(slot);
    });
  return [...days.values()];
}

export function leadingSlotIds(slots) {
  const max = Math.max(0, ...(slots || []).map(s => Number(s.vote_count) || 0));
  if (max === 0) return [];
  return slots.filter(s => Number(s.vote_count) === max).map(s => s.id);
}

// <input type="datetime-local"> works in local time without a zone
export function toLocalInputValue(date) {
  const d = new Date(date);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function formatDateTime(value, locale = dateLocale()) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatDate(value, locale = dateLocale()) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function timeLeft(deadline, now = new Date()) {
  if (!deadline) return null;
  const ms = new Date(deadline) - now;
  if (ms <= 0) return 'Deadline passed';
  const hours = Math.floor(ms / 3600000);
  if (hours < 24) return `${Math.max(1, hours)} hour${hours === 1 ? '' : 's'} left`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} left`;
}

export function initials(name) {
  return (name || '?').slice(0, 2).toUpperCase();
}

export function formatSeconds(total) {
  const s = Math.max(0, Math.floor(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Order for the reveal animation: a few laps through every poster, ending on the pick
export function revealSequence(candidates, selectedId, laps = 3) {
  const list = candidates && candidates.length ? candidates : [];
  if (!list.length) return [];
  const sequence = [];
  for (let lap = 0; lap < laps; lap++) sequence.push(...list);
  const idx = list.findIndex(c => c.id === selectedId);
  for (let i = 0; i <= (idx < 0 ? 0 : idx); i++) sequence.push(list[i]);
  return sequence;
}

export function inviteLink(code, origin = (typeof window !== 'undefined' ? window.location.origin : '')) {
  return `${origin}/join/${code}`;
}

// Accepts a pasted link (https://host/join/TOKEN or reelsociety://join/TOKEN) or the token.
// Tokens are case-sensitive, like Discord's.
export function normalizeInviteCode(raw) {
  const text = String(raw || '').trim();
  const fromLink = text.match(/\/join\/([0-9A-Za-z-]+)/);
  return (fromLink ? fromLink[1] : text).replace(/[^0-9A-Za-z]/g, '').slice(0, 32);
}

// The link without https://, for showing in a small space
export function shortLink(url) {
  return String(url || '').replace(/^https?:\/\//, '');
}

// The API gives each club a link that shows a preview card in message apps
export function groupInviteUrl(group) {
  return group.invite_url || inviteLink(group.invite_code);
}

export function inviteMessage(group) {
  return `Join my movie club ${group.name} on Reel Society! ${groupInviteUrl(group)}`;
}

// One-tap share links. sms:?&body= opens Messages on iPhone and Google Messages on Android.
export function shareLinks(group) {
  const text = encodeURIComponent(inviteMessage(group));
  return {
    text: `sms:?&body=${text}`,
    whatsapp: `https://wa.me/?text=${text}`,
    messenger: `fb-messenger://share/?link=${encodeURIComponent(groupInviteUrl(group))}`,
  };
}

// Club art: a fixed gradient per club, picked from its name so it never changes
export const CLUB_ART = [
  ['#027ac3', '#0b2f4a'],
  ['#ff5a5f', '#4a1416'],
  ['#f5b544', '#4a3208'],
  ['#3dd68c', '#0d3b25'],
  ['#8a8ff0', '#22244a'],
  ['#e8794a', '#4a2010'],
];

export function clubArt(name) {
  const text = String(name || '');
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  const [from, to] = CLUB_ART[hash % CLUB_ART.length];
  const words = text.trim().split(/\s+/).filter(Boolean);
  const letters = words.length >= 2 ? words[0][0] + words[1][0] : text.slice(0, 2);
  return { from, to, letters: (letters || '?').toUpperCase() };
}

// The movie night for the home banner: a picked movie you still need to watch,
// then any picked movie, then a wheel that's waiting to spin
export function featuredNight(active) {
  const list = active || [];
  const picked = list.filter(a => a.movie_title && a.status !== 'collecting_suggestions');
  return picked.find(a => !a.me_watched) || picked[0] || list[0] || null;
}

export function homeLine(night, now = new Date()) {
  if (!night) return '';
  if (night.status === 'collecting_suggestions') {
    return `Suggesting · ${night.suggestion_count} of ${night.member_count} in`;
  }
  if (night.status === 'voting') return 'Voting on a time';
  const left = timeLeft(night.deadline_date, now);
  return left ? `Watching · ${left}` : 'Watching';
}

// People show as the name they chose on their Profile: their username exactly as
// typed (the default), or their own name. The server sends whichever they picked.
export function displayName(name) {
  return String(name || '').trim();
}

// The signed-in member's own name as others see it
export function myName(user) {
  return displayName((user && (user.name || user.username)) || '');
}
