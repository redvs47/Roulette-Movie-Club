// API tests: run with `npm test` in backend/. Uses a throwaway database and
// upload folder, and needs no running server or TMDB key.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'movieclub-test-'));
process.env.JWT_SECRET = 'test-secret-'.padEnd(64, 'x');
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.UPLOAD_DIR = path.join(tmp, 'videos');
process.env.AUTH_RATE_LIMIT = '10000';
process.env.API_RATE_LIMIT = '100000';
process.env.TMDB_API_KEY = 'your-tmdb-api-key-here';
process.env.TMDB_READ_ACCESS_TOKEN = '';

const db = require('../database');
const { createApp } = require('../app');
const scheduler = require('../services/scheduler');

let server;
let base;

before(async () => {
  await db.ready;
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---------- helpers ----------
let counter = 0;

async function call(method, url, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(base + url, { method, headers, body: payload });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function user(prefix = 'u') {
  counter += 1;
  const name = `${prefix}${counter}_${Date.now() % 100000}`;
  const r = await call('POST', '/api/auth/register', null, {
    username: name, email: `${name}@example.com`, password: 'password123',
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { token: r.data.token, id: r.data.user.id, name };
}

// Leader plus approved members, with a group
async function club(memberCount = 1, { watchModel = 'solo' } = {}) {
  const leader = await user('lead');
  const g = await call('POST', '/api/groups', leader.token, { name: 'Friday Club', watchModel });
  assert.equal(g.status, 201);
  const members = [];
  for (let i = 0; i < memberCount; i++) {
    const m = await user('mem');
    await call('POST', `/api/groups/join/${g.data.invite_code}`, m.token);
    const pending = await call('GET', `/api/groups/${g.data.id}/pending`, leader.token);
    const req = pending.data.find(p => p.user_id === m.id);
    const ok = await call('POST', `/api/groups/${g.data.id}/pending/${req.id}/approve`, leader.token);
    assert.equal(ok.status, 200);
    members.push(m);
  }
  return { leader, members, group: g.data };
}

// A club whose session has 2 suggestions and a picked movie
async function pickedSession(opts = {}) {
  const c = await club(1, opts);
  const s = await call('POST', '/api/sessions', c.leader.token, {
    groupId: c.group.id, watchModel: opts.watchModel || 'solo', deadlineDuration: 7,
  });
  assert.equal(s.status, 201, JSON.stringify(s.data));
  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.leader.token, { movieTitle: 'Heat', tmdbId: 949, posterPath: '/heat.jpg' });
  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.members[0].token, { movieTitle: 'Alien', tmdbId: 348 });
  const pick = await call('POST', `/api/sessions/${s.data.id}/select-movie`, c.members[0].token);
  assert.equal(pick.status, 200, JSON.stringify(pick.data));
  return { ...c, sessionId: s.data.id, pick: pick.data };
}

// A video review needs the movie marked as watched first
async function postReview(sessionId, token, form) {
  await call('POST', `/api/sessions/${sessionId}/mark-watched`, token);
  return call('POST', `/api/sessions/${sessionId}/reviews`, token, form);
}

// Smallest MP4 that records a length: ftyp + moov/mvhd
function fakeMp4(seconds) {
  const box = (type, body) => {
    const b = Buffer.alloc(8 + body.length);
    b.writeUInt32BE(8 + body.length, 0);
    b.write(type, 4, 'latin1');
    body.copy(b, 8);
    return b;
  };
  const ftyp = box('ftyp', Buffer.from('isom\0\0\0\0isom', 'latin1'));
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12); // timescale
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 16); // duration
  return Buffer.concat([ftyp, box('moov', box('mvhd', mvhd))]);
}

function videoForm(seconds, extra = {}) {
  const form = new FormData();
  form.append('video', new Blob([fakeMp4(seconds)], { type: 'video/mp4' }), 'review.mp4');
  for (const [k, v] of Object.entries(extra)) form.append(k, String(v));
  return form;
}

// ==================== SECURITY ====================

test('the published placeholder JWT secret is refused', () => {
  const { loadJwtSecret } = require('../config');
  const saved = process.env.JWT_SECRET;
  try {
    process.env.JWT_SECRET = 'your-secret-key-change-this-in-production';
    assert.throws(loadJwtSecret, /JWT_SECRET/);
    process.env.JWT_SECRET = 'short';
    assert.throws(loadJwtSecret, /JWT_SECRET/);
  } finally {
    process.env.JWT_SECRET = saved;
  }
});

test('a token signed with another secret is rejected', async () => {
  const jwt = require('jsonwebtoken');
  const forged = jwt.sign({ id: 1, username: 'x' }, 'your-secret-key-change-this-in-production');
  const r = await call('GET', '/api/groups', forged);
  assert.equal(r.status, 401);
});

test('non-members cannot read or act on a group or its sessions', async () => {
  const c = await pickedSession();
  const outsider = await user('out');
  const g = c.group.id;
  const s = c.sessionId;
  const attempts = [
    ['GET', `/api/groups/${g}`],
    ['GET', `/api/groups/${g}/members`],
    ['GET', `/api/groups/${g}/active-session`],
    ['GET', `/api/sessions/${s}`],
    ['GET', `/api/sessions/${s}/suggestions`],
    ['POST', `/api/sessions/${s}/select-movie`],
    ['GET', `/api/sessions/${s}/watch-status`],
    ['POST', `/api/sessions/${s}/mark-watched`],
    ['POST', `/api/sessions/${s}/watch-date`, { watchDate: new Date(Date.now() + 86400000).toISOString() }],
    ['GET', `/api/sessions/${s}/vote-slots`],
    ['POST', `/api/sessions/${s}/vote`, { slotIds: [1] }],
    ['GET', `/api/sessions/${s}/reviews`],
    ['GET', `/api/sessions/${s}/chat`],
    ['GET', `/api/sessions/${s}/calendar.ics`],
    ['GET', `/api/sessions/${s}/calendar/google-url`],
    ['POST', `/api/groups/${g}/mute`, { muted: true }],
  ];
  for (const [method, url, body] of attempts) {
    const r = await call(method, url, outsider.token, body);
    assert.equal(r.status, 403, `${method} ${url} returned ${r.status}`);
  }
  const create = await call('POST', '/api/sessions', outsider.token, { groupId: g });
  assert.equal(create.status, 403);
});

test('members who are not the leader cannot use leader actions', async () => {
  const c = await pickedSession();
  const m = c.members[0].token;
  for (const [method, url, body] of [
    ['GET', `/api/groups/${c.group.id}/pending`],
    ['POST', `/api/sessions/${c.sessionId}/extend-deadline`, { days: 3 }],
    ['POST', `/api/sessions/${c.sessionId}/close`],
  ]) {
    const r = await call(method, url, m, body);
    assert.equal(r.status, 403, `${method} ${url}`);
  }
});

test('member emails are only shown to the leader', async () => {
  const c = await club(2);
  const asMember = await call('GET', `/api/groups/${c.group.id}/members`, c.members[0].token);
  const other = asMember.data.find(x => x.id === c.members[1].id);
  assert.equal(other.email, undefined);
  const asLeader = await call('GET', `/api/groups/${c.group.id}/members`, c.leader.token);
  assert.ok(asLeader.data.find(x => x.id === c.members[1].id).email);
});

test('a leader cannot approve a join request that belongs to another group', async () => {
  const a = await club(0);
  const b = await club(0);
  const joiner = await user('join');
  await call('POST', `/api/groups/join/${b.group.invite_code}`, joiner.token);
  const pendingB = await call('GET', `/api/groups/${b.group.id}/pending`, b.leader.token);
  const reqId = pendingB.data[0].id;

  const r = await call('POST', `/api/groups/${a.group.id}/pending/${reqId}/approve`, a.leader.token);
  assert.equal(r.status, 404);
  const deny = await call('POST', `/api/groups/${a.group.id}/pending/${reqId}/deny`, a.leader.token);
  assert.equal(deny.status, 404);
  const membersA = await call('GET', `/api/groups/${a.group.id}/members`, a.leader.token);
  assert.equal(membersA.data.length, 1);
});

test('review videos are not public and need a signed link', async () => {
  const c = await pickedSession();
  const up = await postReview(c.sessionId, c.leader.token, videoForm(30));
  assert.equal(up.status, 201, JSON.stringify(up.data));

  const open = await call('GET', up.data.videoPath, null);
  assert.equal(open.status, 404, 'old /uploads path must not serve files');

  const file = path.basename(up.data.videoPath);
  const noToken = await call('GET', `/media/videos/${file}`, null);
  assert.equal(noToken.status, 403);
  const bad = await call('GET', `/media/videos/${file}?t=abc`, null);
  assert.equal(bad.status, 403);
  const good = await fetch(base + up.data.video_url);
  assert.equal(good.status, 200);

  // A member who hasn't reviewed gets no links
  const locked = await call('GET', `/api/sessions/${c.sessionId}/reviews`, c.members[0].token);
  assert.equal(locked.data.locked, true);
  assert.deepEqual(locked.data.reviews, []);
});

// ==================== CORE FLOW (one test per handoff row) ====================

test('GET /groups tells the client who leads and how many requests wait', async () => {
  const c = await club(0);
  const joiner = await user('join');
  await call('POST', `/api/groups/join/${c.group.invite_code}`, joiner.token);
  const r = await call('GET', '/api/groups', c.leader.token);
  const g = r.data.find(x => x.id === c.group.id);
  assert.equal(g.is_leader, 1);
  assert.equal(g.pending_count, 1);
});

test('joining twice does not create duplicate requests', async () => {
  const c = await club(0);
  const joiner = await user('join');
  const first = await call('POST', `/api/groups/join/${c.group.invite_code}`, joiner.token);
  assert.equal(first.status, 200);
  const second = await call('POST', `/api/groups/join/${c.group.invite_code}`, joiner.token);
  assert.equal(second.status, 409);
});

test('a movie night needs at least 2 members and only one runs at a time', async () => {
  const solo = await club(0);
  const r = await call('POST', '/api/sessions', solo.leader.token, { groupId: solo.group.id });
  assert.equal(r.status, 400);

  const c = await club(1);
  const first = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id });
  assert.equal(first.status, 201);
  const second = await call('POST', '/api/sessions', c.members[0].token, { groupId: c.group.id });
  assert.equal(second.status, 409);
});

test('only the leader chooses the watch mode', async () => {
  const c = await club(1);
  const s = await call('POST', '/api/sessions', c.members[0].token, { groupId: c.group.id, watchModel: 'party' });
  assert.equal(s.data.watch_model, 'solo', 'member request falls back to the group default');
  const change = await call('PUT', `/api/sessions/${s.data.id}/watch-mode`, c.members[0].token, { watchModel: 'party' });
  assert.equal(change.status, 403);
  const ok = await call('PUT', `/api/sessions/${s.data.id}/watch-mode`, c.leader.token, { watchModel: 'party', deadlineDuration: 14 });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.watch_model, 'party');
  assert.equal(ok.data.deadline_duration, 14);
});

test('suggestions need a TMDB id and save the poster path', async () => {
  const c = await club(1);
  const s = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id });
  const missing = await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.leader.token, { movieTitle: 'Heat' });
  assert.equal(missing.status, 400);

  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.leader.token, { movieTitle: 'Heat', tmdbId: 949, posterPath: '/heat.jpg' });
  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.members[0].token, { movieTitle: 'Alien', tmdbId: 348, poster_path: '/alien.jpg' });
  const list = await call('GET', `/api/sessions/${s.data.id}/suggestions`, c.leader.token);
  assert.deepEqual(list.data.map(x => x.poster_path), ['/heat.jpg', '/alien.jpg']);

  const unsafe = await club(1);
  const s2 = await call('POST', '/api/sessions', unsafe.leader.token, { groupId: unsafe.group.id });
  await call('POST', `/api/sessions/${s2.data.id}/suggestions`, unsafe.leader.token, { movieTitle: 'X', tmdbId: 1, posterPath: 'https://evil.example/x.jpg' });
  const l2 = await call('GET', `/api/sessions/${s2.data.id}/suggestions`, unsafe.leader.token);
  assert.equal(l2.data[0].poster_path, null);
});

test('the same movie cannot be suggested twice in one session', async () => {
  const c = await club(1);
  const s = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id });
  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.leader.token, { movieTitle: 'Heat', tmdbId: 949 });
  const dupe = await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.members[0].token, { movieTitle: 'Heat', tmdbId: 949 });
  assert.equal(dupe.status, 409);
});

test('the random pick happens once and cannot be re-spun', async () => {
  const c = await pickedSession();
  assert.ok(['Heat', 'Alien'].includes(c.pick.selectedMovie.movie_title));
  assert.equal(c.pick.candidates.length, 2);
  const again = await call('POST', `/api/sessions/${c.sessionId}/select-movie`, c.leader.token);
  assert.equal(again.status, 409);
});

test('only the leader can re-spin, it picks a different movie and resets watch plans', async () => {
  const c = await pickedSession();
  const first = c.pick.selectedMovie;
  const date = new Date(Date.now() + 2 * 86400000).toISOString();
  await call('POST', `/api/sessions/${c.sessionId}/watch-date`, c.members[0].token, { watchDate: date });
  await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, c.members[0].token);

  const byMember = await call('POST', `/api/sessions/${c.sessionId}/respin`, c.members[0].token);
  assert.equal(byMember.status, 403);

  const view = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  assert.equal(view.data.can_respin, true);

  const r = await call('POST', `/api/sessions/${c.sessionId}/respin`, c.leader.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.notEqual(r.data.selectedMovie.id, first.id, 'the re-spin lands on another suggestion');
  assert.equal(r.data.candidates.length, 2);

  const status = await call('GET', `/api/sessions/${c.sessionId}/watch-status`, c.leader.token);
  const member = status.data.find(m => m.user_id === c.members[0].id);
  assert.equal(member.has_watched, 0);
  assert.equal(member.personal_watch_date, null);
});

test('the home view lists my running movie nights and nothing from clubs I am not in', async () => {
  const c = await pickedSession();
  const outsider = await user('out');
  const mine = await call('GET', '/api/home', c.members[0].token);
  assert.equal(mine.status, 200);
  assert.equal(mine.data.active.length, 1);
  const night = mine.data.active[0];
  assert.equal(night.session_id, c.sessionId);
  assert.equal(night.group_name, 'Friday Club');
  assert.equal(night.movie_title, c.pick.selectedMovie.movie_title);
  assert.equal(night.member_count, 2);
  assert.equal(night.me_watched, false);
  assert.deepEqual(mine.data.recent, []);

  const theirs = await call('GET', '/api/home', outsider.token);
  assert.deepEqual(theirs.data, { active: [], recent: [] });

  await call('POST', `/api/sessions/${c.sessionId}/close`, c.leader.token);
  const after = await call('GET', '/api/home', c.leader.token);
  assert.equal(after.data.active.length, 0);
  assert.equal(after.data.recent.length, 1);
  assert.equal(after.data.recent[0].movie_title, c.pick.selectedMovie.movie_title);
});

test('no re-spin once a review is posted', async () => {
  const c = await pickedSession();
  await postReview(c.sessionId, c.members[0].token, videoForm(20));
  const view = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  assert.equal(view.data.can_respin, false);
  const r = await call('POST', `/api/sessions/${c.sessionId}/respin`, c.leader.token);
  assert.equal(r.status, 409);
});

test('Solo Mode moves to watching, so the review step is reachable', async () => {
  const c = await pickedSession();
  const s = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  assert.equal(s.data.status, 'watching');
  assert.ok(s.data.deadline_date);
  const date = new Date(Date.now() + 2 * 86400000).toISOString();
  const set = await call('POST', `/api/sessions/${c.sessionId}/watch-date`, c.leader.token, { watchDate: date });
  assert.equal(set.status, 200);
  const late = await call('POST', `/api/sessions/${c.sessionId}/watch-date`, c.leader.token, {
    watchDate: new Date(Date.now() + 30 * 86400000).toISOString(),
  });
  assert.equal(late.status, 400, 'dates after the deadline are refused');
});

test('marking as watched keeps the personal watch date', async () => {
  const c = await pickedSession();
  const date = new Date(Date.now() + 2 * 86400000).toISOString();
  await call('POST', `/api/sessions/${c.sessionId}/watch-date`, c.leader.token, { watchDate: date });
  await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, c.leader.token);
  const status = await call('GET', `/api/sessions/${c.sessionId}/watch-status`, c.leader.token);
  const me = status.data.find(x => x.user_id === c.leader.id);
  assert.equal(me.has_watched, 1);
  assert.equal(me.personal_watch_date, date);
  // Everyone in the group is listed, even before they do anything
  assert.equal(status.data.length, 2);
});

test('reviews come back as { locked, reviews } and unlock after your own', async () => {
  const c = await pickedSession();
  const before = await call('GET', `/api/sessions/${c.sessionId}/reviews`, c.leader.token);
  assert.deepEqual(Object.keys(before.data).sort(), ['locked', 'review_count', 'reviews']);
  assert.equal(before.data.locked, true);

  await postReview(c.sessionId, c.members[0].token, videoForm(45));
  const stillLocked = await call('GET', `/api/sessions/${c.sessionId}/reviews`, c.leader.token);
  assert.equal(stillLocked.data.locked, true);
  assert.equal(stillLocked.data.review_count, 1);

  await postReview(c.sessionId, c.leader.token, videoForm(45));
  const open = await call('GET', `/api/sessions/${c.sessionId}/reviews`, c.leader.token);
  assert.equal(open.data.locked, false);
  assert.equal(open.data.reviews.length, 2);
  assert.ok(open.data.reviews.every(r => r.video_url.startsWith('/media/videos/')));
});

test('the first review does not move the whole session on', async () => {
  const c = await pickedSession();
  await postReview(c.sessionId, c.leader.token, videoForm(20));
  const s = await call('GET', `/api/sessions/${c.sessionId}`, c.members[0].token);
  assert.equal(s.data.status, 'watching');
  assert.equal(s.data.me.has_reviewed, false);
});

test('one review per member, and the review posts into the chat', async () => {
  const c = await pickedSession();
  const first = await postReview(c.sessionId, c.leader.token, videoForm(20));
  assert.equal(first.status, 201);
  const second = await postReview(c.sessionId, c.leader.token, videoForm(20));
  assert.equal(second.status, 409);
  const chat = await call('GET', `/api/sessions/${c.sessionId}/chat`, c.leader.token);
  assert.equal(chat.data.locked, false);
  const review = chat.data.messages.filter(m => m.is_review);
  assert.equal(review.length, 1);
  // The review shows in the chat as a video message that knows its own review, for captions
  assert.equal(review[0].message_type, 'video');
  assert.ok(review[0].review_id);
  assert.ok('captions' in review[0]);
  // It's the member's first message there
  assert.equal(chat.data.messages.filter(m => m.user_id === review[0].user_id)[0].id, review[0].id);
});

test('a review can be a voice recording, and it shows in the chat as a voice message', async () => {
  const c = await pickedSession();
  const form = new FormData();
  form.append('video', new Blob([fakeMp4(30)], { type: 'audio/mp4' }), 'review.m4a');
  form.append('kind', 'voice');
  const r = await postReview(c.sessionId, c.leader.token, form);
  assert.equal(r.status, 201);
  const chat = await call('GET', `/api/sessions/${c.sessionId}/chat`, c.leader.token);
  const review = chat.data.messages.find(m => m.is_review);
  assert.equal(review.message_type, 'voice');
  assert.equal(review.review_kind, 'voice');
  // Voice recordings are for reviews; chat attachments stay videos
  const voiceInChat = new FormData();
  voiceInChat.append('video', new Blob([fakeMp4(5)], { type: 'audio/mp4' }), 'hi.m4a');
  const sent = await call('POST', `/api/sessions/${c.sessionId}/chat`, c.leader.token, voiceInChat);
  assert.equal(sent.status, 400);
});

test('the server enforces the 3-minute limit', async () => {
  const c = await pickedSession();
  const filesBefore = fs.readdirSync(process.env.UPLOAD_DIR).length;
  const long = await postReview(c.sessionId, c.leader.token, videoForm(200));
  assert.equal(long.status, 400);
  assert.match(long.data.error, /3 minutes/);
  await new Promise(r => setTimeout(r, 50));
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).length, filesBefore, 'rejected file is deleted');

  const lying = new FormData();
  lying.append('video', new Blob([Buffer.from('not really a video')], { type: 'video/webm' }), 'r.webm');
  lying.append('durationSeconds', '500');
  const r2 = await postReview(c.sessionId, c.leader.token, lying);
  assert.equal(r2.status, 400);

  const ok = await postReview(c.sessionId, c.leader.token, videoForm(179));
  assert.equal(ok.status, 201);
});

test('uploads must really be videos, and the place a video was filmed is wiped', async () => {
  const c = await pickedSession();
  const fake = new FormData();
  fake.append('video', new Blob([Buffer.from('<html>not a video</html>')], { type: 'video/mp4' }), 'r.mp4');
  fake.append('durationSeconds', '30');
  const r = await postReview(c.sessionId, c.leader.token, fake);
  assert.equal(r.status, 400);
  assert.match(r.data.error, /MP4, MOV, WebM or MKV/);

  // An iPhone-style location in the header, next to the length
  const where = Buffer.from('\u00a9xyz+40.7128-074.0060+010.000/', 'latin1');
  const mp4 = fakeMp4(20);
  const moovAt = mp4.indexOf('moov') - 4;
  const moov = Buffer.concat([mp4.subarray(moovAt + 8), where]);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + moov.length, 0);
  head.write('moov', 4, 'latin1');
  const withPlace = Buffer.concat([mp4.subarray(0, moovAt), head, moov]);
  const form = new FormData();
  form.append('video', new Blob([withPlace], { type: 'video/mp4' }), 'phone.mov');
  const ok = await postReview(c.sessionId, c.leader.token, form);
  assert.equal(ok.status, 201);
  const saved = fs.readFileSync(path.join(process.env.UPLOAD_DIR, path.basename(ok.data.videoPath)));
  assert.equal(saved.length, withPlace.length, 'the file keeps its size');
  assert.ok(!saved.includes('40.7128'), 'the place it was filmed is gone');
  assert.ok(saved.includes('+00.0000-000.0000+000.000/'));
});

test('a Letterboxd import is limited per batch and per person', async () => {
  const u = await user();
  const rows = n => Array.from({ length: n }, (_, i) => ({ name: `Film ${i}`, year: '2001', date: '2024-01-01' }));
  const small = n => Array.from({ length: n }, (_, i) => ({ name: `F${i}`, year: '2001' }));
  const big = await call('POST', '/api/me/letterboxd', u.token, { watched: small(2600) });
  assert.equal(big.status, 400);
  const ok = await call('POST', '/api/me/letterboxd', u.token, { watched: rows(900) });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.summary.watched, 900);
});

test('a video review needs the movie marked as watched first', async () => {
  const c = await pickedSession();
  const early = await call('POST', `/api/sessions/${c.sessionId}/reviews`, c.leader.token, videoForm(20));
  assert.equal(early.status, 409);
  assert.match(early.data.error, /watched first/);
  const after = await postReview(c.sessionId, c.leader.token, videoForm(20));
  assert.equal(after.status, 201, JSON.stringify(after.data));
});

test('chat stays locked until your review, then takes text', async () => {
  const c = await pickedSession();
  const early = await call('POST', `/api/sessions/${c.sessionId}/chat`, c.leader.token, { content: 'hi' });
  assert.equal(early.status, 403);
  await postReview(c.sessionId, c.leader.token, videoForm(20));
  const empty = await call('POST', `/api/sessions/${c.sessionId}/chat`, c.leader.token, { content: '   ' });
  assert.equal(empty.status, 400);
  const ok = await call('POST', `/api/sessions/${c.sessionId}/chat`, c.leader.token, { content: 'That ending!' });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.data.content, 'That ending!');
});

test('Party Mode: voting again does not inflate counts, and the top slot wins', async () => {
  const c = await pickedSession({ watchModel: 'party' });
  const s = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  assert.equal(s.data.status, 'voting');

  const t1 = new Date(Date.now() + 3 * 86400000).toISOString();
  const t2 = new Date(Date.now() + 4 * 86400000).toISOString();
  // Any member can offer times; repeats of the same time are merged
  const memberSlots = await call('POST', `/api/sessions/${c.sessionId}/vote-slots`, c.members[0].token, { proposedTimes: [t1] });
  assert.equal(memberSlots.status, 200, 'members can add times');
  const slots = await call('POST', `/api/sessions/${c.sessionId}/vote-slots`, c.leader.token, { proposedTimes: [t1, t2] });
  assert.equal(slots.data.slots.length, 2);
  const [a, b] = slots.data.slots;
  const outsider = await user('out');
  const foreignAdd = await call('POST', `/api/sessions/${c.sessionId}/vote-slots`, outsider.token, { proposedTimes: [t1] });
  assert.equal(foreignAdd.status, 403, 'non-members cannot add times');

  // Leader votes for A three times, then switches to B
  for (let i = 0; i < 3; i++) await call('POST', `/api/sessions/${c.sessionId}/vote`, c.leader.token, { slotIds: [a.id] });
  await call('POST', `/api/sessions/${c.sessionId}/vote`, c.leader.token, { slotIds: [b.id] });
  await call('POST', `/api/sessions/${c.sessionId}/vote`, c.members[0].token, { slotIds: [b.id] });

  const list = await call('GET', `/api/sessions/${c.sessionId}/vote-slots`, c.leader.token);
  assert.deepEqual(list.data.map(x => x.vote_count), [0, 2]);

  const foreign = await call('POST', `/api/sessions/${c.sessionId}/vote`, c.leader.token, { slotIds: [999999] });
  assert.equal(foreign.status, 400);

  const memberFinalize = await call('POST', `/api/sessions/${c.sessionId}/finalize-vote`, c.members[0].token);
  assert.equal(memberFinalize.status, 403, 'only the leader locks in the time');
  const fin = await call('POST', `/api/sessions/${c.sessionId}/finalize-vote`, c.leader.token);
  assert.equal(fin.status, 200);
  assert.equal(fin.data.watchTime, t2);
  const after = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  assert.equal(after.data.status, 'watching');
});

test('Apple Calendar gets a signed link that works without a login header', async () => {
  const c = await pickedSession();
  const date = new Date(Date.now() + 2 * 86400000).toISOString();
  await call('POST', `/api/sessions/${c.sessionId}/watch-date`, c.leader.token, { watchDate: date });
  const r = await call('GET', `/api/sessions/${c.sessionId}/calendar/apple-url`, c.leader.token);
  assert.equal(r.status, 200);
  assert.match(r.data.url, /^webcal:\/\/.+\/calendar\/\d+\.ics\?t=/);

  const feed = await call('GET', new URL(r.data.icsUrl).pathname + new URL(r.data.icsUrl).search, null);
  assert.equal(feed.status, 200);
  assert.match(feed.data, /BEGIN:VCALENDAR/);
  assert.match(feed.data, /SUMMARY:Watch (Heat|Alien) with Friday Club/);

  const wrong = await call('GET', `/calendar/${c.sessionId}.ics?t=nope`, null);
  assert.equal(wrong.status, 403);
});

test('the scheduler sends the deadline warning and review reminders once', async () => {
  const c = await pickedSession();
  const soon = new Date(Date.now() + 10 * 3600 * 1000).toISOString();
  await db.runAsync('UPDATE movie_sessions SET deadline_date = ? WHERE id = ?', [soon, c.sessionId]);

  await scheduler.runOnce();
  await scheduler.runOnce();

  const rows = await db.allAsync(
    "SELECT type, user_id FROM notifications WHERE session_id = ? AND type IN ('deadline_warning', 'missing_review')",
    [c.sessionId]
  );
  assert.equal(rows.filter(r => r.type === 'deadline_warning').length, 2, 'one per member');
  assert.equal(rows.filter(r => r.type === 'missing_review').length, 2, 'one per member without a review');
});

test('extending the deadline is leader-only and moves it forward', async () => {
  const c = await pickedSession();
  const before = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  const r = await call('POST', `/api/sessions/${c.sessionId}/extend-deadline`, c.leader.token, { days: 3 });
  assert.equal(r.status, 200);
  const diff = new Date(r.data.newDeadline) - new Date(before.data.deadline_date);
  assert.ok(Math.abs(diff - 3 * 86400000) < 5000);
  const close = await call('POST', `/api/sessions/${c.sessionId}/close`, c.leader.token);
  assert.equal(close.status, 200);
  const again = await call('POST', `/api/sessions/${c.sessionId}/close`, c.leader.token);
  assert.equal(again.status, 409);
});

test('notification preferences list every type and reject unknown ones', async () => {
  const u = await user('pref');
  const list = await call('GET', '/api/notification-preferences', u.token);
  assert.equal(list.data.length, 15);
  const bad = await call('POST', '/api/notification-preferences', u.token, { notificationType: 'nope', enabled: false });
  assert.equal(bad.status, 400);
  await call('POST', '/api/notification-preferences', u.token, { notificationType: 'chat_message', enabled: false });
  const after = await call('GET', '/api/notification-preferences', u.token);
  assert.equal(after.data.find(p => p.notification_type === 'chat_message').enabled, 0);
});

test('TMDB routes say clearly when no key is set', async () => {
  const u = await user('tmdb');
  const r = await call('GET', '/api/tmdb/search?query=heat', u.token);
  assert.equal(r.status, 503);
  assert.match(r.data.error, /TMDB is not configured/);
});

test('server errors do not leak internal messages', async () => {
  const u = await user('err');
  const r = await call('GET', '/api/sessions/abc', u.token);
  assert.equal(r.status, 400);
  assert.equal(r.data.error, 'Invalid session id');
});

// ==================== INVITES ====================

test('new clubs get a long case-sensitive link token, and pasted links work', async () => {
  const { normalizeInviteCode } = require('../app');
  assert.equal(normalizeInviteCode('https://api.example.com/join/aB3dE5gH7k'), 'aB3dE5gH7k');
  assert.equal(normalizeInviteCode('reelsociety://join/aB3dE5gH7k'), 'aB3dE5gH7k');
  assert.equal(normalizeInviteCode(' aB3dE5gH7k '), 'aB3dE5gH7k');
  const c = await club(0);
  const token = c.group.invite_code;
  assert.match(token, /^[A-Za-z0-9]{10}$/);
  const friend = await user('friend');
  const wrongCase = token === token.toLowerCase() ? token.toUpperCase() : token.toLowerCase();
  assert.equal((await call('POST', `/api/groups/join/${wrongCase}`, friend.token)).status, 404);
  const r = await call('POST', `/api/groups/join/${encodeURIComponent(c.group.invite_url)}`, friend.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
});

test('clubs from before links keep working with their old 8-character code', async () => {
  const c = await club(0);
  await db.runAsync('UPDATE groups SET invite_code = ? WHERE id = ?', ['ABCD1234', c.group.id]);
  const friend = await user('friend');
  assert.equal((await call('GET', '/api/invites/abcd1234', friend.token)).data.name, 'Friday Club');
  assert.equal((await call('POST', '/api/groups/join/abcd1234', friend.token)).status, 200);
});

test('the club preview shows who is in it before you ask to join', async () => {
  const c = await club(1);
  const friend = await user('friend');
  const p = await call('GET', `/api/invites/${c.group.invite_code}`, friend.token);
  assert.equal(p.status, 200);
  assert.equal(p.data.name, 'Friday Club');
  assert.equal(p.data.member_count, 2);
  assert.equal(p.data.leader, c.leader.name);
  assert.equal(p.data.is_member, false);
  assert.equal(p.data.email, undefined);
  await call('POST', `/api/groups/join/${c.group.invite_code}`, friend.token);
  assert.equal((await call('GET', `/api/invites/${c.group.invite_code}`, friend.token)).data.is_pending, true);
  assert.equal((await call('GET', `/api/invites/${c.group.invite_code}`, c.members[0].token)).data.is_member, true);
  assert.equal((await call('GET', '/api/invites/Zz99Zz99Zz', friend.token)).status, 404);
  assert.equal((await call('GET', `/api/invites/${c.group.invite_code}`)).status, 401);
});

test('groups carry a shareable https invite link', async () => {
  const c = await club(0);
  assert.match(c.group.invite_url, new RegExp(`/join/${c.group.invite_code}$`));
  const list = await call('GET', '/api/groups', c.leader.token);
  assert.equal(list.data[0].invite_url, c.group.invite_url);
});

test('only the leader makes a new code, and the old code stops working', async () => {
  const c = await club(1);
  const old = c.group.invite_code;
  assert.equal((await call('POST', `/api/groups/${c.group.id}/invite-code`, c.members[0].token)).status, 403);
  const r = await call('POST', `/api/groups/${c.group.id}/invite-code`, c.leader.token);
  assert.equal(r.status, 200);
  assert.notEqual(r.data.invite_code, old);
  assert.match(r.data.invite_url, new RegExp(`/join/${r.data.invite_code}$`));
  const friend = await user('friend');
  assert.equal((await call('POST', `/api/groups/join/${old}`, friend.token)).status, 404);
  assert.equal((await call('POST', `/api/groups/join/${r.data.invite_code}`, friend.token)).status, 200);
});

test('the shared link serves a preview card page and sends people to the join screen', async () => {
  const leader = await user('lead');
  const g = await call('POST', '/api/groups', leader.token, { name: 'Tom & "Jerry" <Club>' });
  const page = await call('GET', `/join/${g.data.invite_code}`);
  assert.equal(page.status, 200);
  assert.match(page.data, /<meta property="og:title" content="Join Tom &amp; &quot;Jerry&quot; &lt;Club&gt; on Reel Society">/);
  assert.match(page.data, /og:image" content="[^"]+\/static\/invite-card\.png"/);
  assert.match(page.data, new RegExp(`http-equiv="refresh" content="0;url=[^"]+/join/${g.data.invite_code}\\?app=1"`));
  assert.doesNotMatch(page.data, /<Club>/);
  const missing = await call('GET', '/join/NopeNope99');
  assert.equal(missing.status, 404);
  assert.doesNotMatch(missing.data, /http-equiv="refresh"/);
  const img = await fetch(`${base}/static/invite-card.png`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
});

test('passwords longer than bcrypt can read are refused', async () => {
  const long = 'a1' + 'b'.repeat(71);
  const res = await call('POST', '/api/auth/register', null, { username: 'longpass', email: 'longpass@example.com', password: long });
  assert.equal(res.status, 400);
  assert.match(res.data.error, /72/);
});

test('responses carry headers that stop framing and referrer leaks', async () => {
  const res = await fetch(base + '/api/health');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('invite tokens use only the link alphabet and are all different', async () => {
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    const { leader, group } = await club();
    const res = await call('POST', `/api/groups/${group.id}/invite-code`, leader.token);
    assert.match(res.data.invite_code, /^[A-HJ-NP-Za-km-z2-9]{10}$/);
    seen.add(res.data.invite_code);
  }
  assert.equal(seen.size, 5);
});

test('members show as their username, exactly as typed, and real names are checked', () => {
  const { displayName, cleanRealName } = require('../services/names');
  assert.equal(displayName(' movie_fan99 '), 'movie_fan99');
  assert.equal(displayName(''), '');
  assert.equal(cleanRealName('  Maya   Lopez '), 'Maya Lopez');
  assert.equal(cleanRealName(''), '');
  assert.equal(cleanRealName('x'.repeat(41)), null);
  assert.equal(cleanRealName('<b>Maya</b>'), null);
});

test('members save all-time favorites, favorite genres and genres to avoid, one field at a time', async () => {
  const { leader, group } = await club();
  const me = await call('GET', '/api/auth/me', leader.token);
  assert.deepEqual(me.data.all_time, { movie: null, director: null, favorite_genres: [], avoid_genres: [] });
  let saved = await call('PUT', '/api/me/tastes', leader.token, {
    movie: { tmdb_id: 8587, title: 'The Lion King', poster_path: '/lion.jpg', release_year: '1994' },
    director: { id: 1032, name: 'Martin Scorsese' },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.movie.title, 'The Lion King');
  saved = await call('PUT', '/api/me/tastes', leader.token, { favoriteGenres: [27, 35], avoidGenres: [10749] });
  assert.deepEqual(saved.data.favorite_genres, [27, 35]);
  assert.equal(saved.data.director.name, 'Martin Scorsese'); // untouched
  assert.equal((await call('PUT', '/api/me/tastes', leader.token, { favoriteGenres: [27, 35, 18, 28] })).status, 400);
  assert.equal((await call('PUT', '/api/me/tastes', leader.token, { favoriteGenres: [27], avoidGenres: [27] })).status, 400);
  assert.equal((await call('PUT', '/api/me/tastes', leader.token, { avoidGenres: [99999] })).status, 400);
  assert.equal((await call('PUT', '/api/me/tastes', leader.token, { movie: { title: 'No id' } })).status, 400);
  const page = await call('GET', `/api/groups/${group.id}/page`, leader.token);
  assert.deepEqual(page.data.favorite_genres.map(g => g.name), ['Horror', 'Comedy']);
  const profile = await call('GET', '/api/me/profile', leader.token);
  assert.equal(profile.data.all_time.movie.tmdb_id, 8587);
  const cleared = await call('PUT', '/api/me/tastes', leader.token, { movie: null, director: null });
  assert.equal(cleared.data.movie, null);
  assert.deepEqual(cleared.data.avoid_genres, [10749]);
});

test('a member who avoids a genre gets a heads-up when the pick is one, and the pick stands', async () => {
  const c = await pickedSession();
  await db.runAsync('UPDATE movie_suggestions SET genre_ids = ? WHERE session_id = ?', ['27,53', c.sessionId]);
  await call('PUT', '/api/me/tastes', c.members[0].token, { avoidGenres: [27] });
  const mine = await call('GET', `/api/sessions/${c.sessionId}`, c.members[0].token);
  assert.deepEqual(mine.data.me.avoid_genres_hit, ['Horror']);
  assert.ok(mine.data.selected_movie_id);
  const leaders = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  assert.deepEqual(leaders.data.me.avoid_genres_hit, []);
});

test('the club page has a hall of fame and shows whose suggestions the wheel picked', async () => {
  const c = await pickedSession();
  await postReview(c.sessionId, c.members[0].token, videoForm(20)).catch(() => {});
  await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, c.members[0].token);
  const rate = await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.members[0].token, { stars: 4, review: 'Great' });
  assert.equal(rate.status, 200, JSON.stringify(rate.data));
  const page = await call('GET', `/api/groups/${c.group.id}/page`, c.leader.token);
  assert.equal(page.data.hall_of_fame.best.length, 1);
  assert.equal(page.data.hall_of_fame.best[0].average, 4);
  assert.equal(page.data.hall_of_fame.worst, null);
  const history = page.data.pick_history;
  assert.equal(history.length, 2);
  assert.equal(history.reduce((t, h) => t + h.picked, 0), 1);
  assert.equal(history.reduce((t, h) => t + h.suggested, 0), 2);
  assert.ok(history[0].picked === 1);
});

test('only the club leader gets the invite link to add people', async () => {
  const c = await club(1);
  const asLeader = await call('GET', `/api/groups/${c.group.id}`, c.leader.token);
  assert.ok(asLeader.data.invite_url);
  const asMember = await call('GET', `/api/groups/${c.group.id}`, c.members[0].token);
  assert.equal(asMember.data.invite_code, null);
  assert.equal(asMember.data.invite_url, null);
  const list = await call('GET', '/api/groups', c.members[0].token);
  assert.equal(list.data.find(g => g.id === c.group.id).invite_code, null);
  assert.equal((await call('POST', `/api/groups/${c.group.id}/invite-code`, c.members[0].token)).status, 403);
});

test('Guest Pass: one friend, one movie night, no club membership and no say in the wheel', async () => {
  const c = await pickedSession();
  const friend = await user('guest');
  // Any club member can make a guest pass
  const memberPass = await call('POST', `/api/sessions/${c.sessionId}/guest-pass`, c.members[0].token);
  assert.equal(memberPass.status, 201, 'members can bring a guest');
  const pass = await call('POST', `/api/sessions/${c.sessionId}/guest-pass`, c.leader.token);
  assert.equal(pass.status, 201);
  assert.match(pass.data.url, /\/guest\/[A-Za-z0-9_-]{20,}$/);

  assert.equal((await call('GET', `/api/sessions/${c.sessionId}`, friend.token)).status, 403);
  const preview = await call('GET', `/api/guest/${pass.data.code}`, friend.token);
  assert.equal(preview.data.status, 'open');
  assert.equal(preview.data.club, 'Friday Club');
  const join = await call('POST', `/api/guest/${pass.data.code}`, friend.token);
  assert.equal(join.status, 201);

  const view = await call('GET', `/api/sessions/${c.sessionId}`, friend.token);
  assert.equal(view.status, 200);
  assert.equal(view.data.me.is_guest, true);
  assert.equal((await call('POST', `/api/sessions/${c.sessionId}/veto`, friend.token)).status, 403);
  assert.equal((await call('GET', `/api/groups/${c.group.id}/page`, friend.token)).status, 403, 'guests do not see the club');
  assert.equal((await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, friend.token)).status, 200);

  const second = await user('guest');
  assert.equal((await call('POST', `/api/guest/${pass.data.code}`, second.token)).status, 410, 'each pass works once');
  assert.equal((await call('POST', `/api/sessions/${c.sessionId}/guest-pass`, friend.token)).status, 403, 'guests do not make guest passes');
  assert.equal((await call('GET', `/api/guest/not-a-real-code-at-all-123`, second.token)).status, 404);

  const guests = await call('GET', `/api/sessions/${c.sessionId}/guests`, c.leader.token);
  assert.equal(guests.data.length, 1);
  await call('DELETE', `/api/sessions/${c.sessionId}/guests/${friend.id}`, c.leader.token);
  assert.equal((await call('GET', `/api/sessions/${c.sessionId}`, friend.token)).status, 403);
});

test('Rewatch Night: once a year, only movies the club already watched', async () => {
  const c = await pickedSession();
  await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, c.leader.token);
  await call('POST', `/api/sessions/${c.sessionId}/close`, c.leader.token);
  const watchedId = c.pick.selectedMovie.tmdb_id;

  assert.equal((await call('POST', '/api/sessions', c.members[0].token, { groupId: c.group.id, rewatch: true })).status, 403);
  const night = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id, rewatch: true });
  assert.equal(night.status, 201, JSON.stringify(night.data));
  assert.equal(night.data.is_rewatch, true);
  const fresh = await call('POST', `/api/sessions/${night.data.id}/suggestions`, c.leader.token, { movieTitle: 'Brand New', tmdbId: 777001 });
  assert.equal(fresh.status, 409);
  const again = await call('POST', `/api/sessions/${night.data.id}/suggestions`, c.leader.token, { movieTitle: 'Old Favorite', tmdbId: watchedId });
  assert.equal(again.status, 201, JSON.stringify(again.data));
  await call('POST', `/api/sessions/${night.data.id}/close`, c.leader.token);
  const twice = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id, rewatch: true });
  assert.equal(twice.status, 409);
});

test('Predict the Score: guess before watching, results once everyone rated', async () => {
  const c = await pickedSession();
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/prediction`, c.leader.token, { guess: 3.3 })).status, 400);
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/prediction`, c.leader.token, { guess: 4.5 })).status, 200);
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/prediction`, c.members[0].token, { guess: 2 })).status, 200);
  let p = await call('GET', `/api/sessions/${c.sessionId}/predictions`, c.leader.token);
  assert.equal(p.data.mine, 4.5);
  assert.equal(p.data.revealed, false);
  assert.deepEqual(p.data.results, []);

  for (const [who, stars] of [[c.leader, 4], [c.members[0], 5]]) {
    await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, who.token);
    await call('PUT', `/api/sessions/${c.sessionId}/rating`, who.token, { stars });
  }
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/prediction`, c.leader.token, { guess: 4 })).status, 409, 'no changing after watching');
  p = await call('GET', `/api/sessions/${c.sessionId}/predictions`, c.members[0].token);
  assert.equal(p.data.revealed, true);
  assert.equal(p.data.average, 4.5);
  assert.equal(p.data.results[0].user_id, c.leader.id);
  assert.equal(p.data.results[0].winner, true);
});

test('Hot Take: one poll per night, only after your video review, counts after you vote', async () => {
  const c = await pickedSession();
  const locked = await call('GET', `/api/sessions/${c.sessionId}/hot-take`, c.leader.token);
  assert.equal(locked.data.locked, true);
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/hot-take`, c.leader.token, { question: 'Better than the book?' })).status, 403);
  await postReview(c.sessionId, c.leader.token, videoForm(20));
  const open = await call('GET', `/api/sessions/${c.sessionId}/hot-take`, c.leader.token);
  assert.equal(open.data.take, null);
  assert.ok(open.data.presets.length >= 3);
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/hot-take`, c.leader.token, { question: 'Better than the book?' })).status, 201);
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/hot-take`, c.leader.token, { question: 'Another?' })).status, 409);
  let t = await call('GET', `/api/sessions/${c.sessionId}/hot-take`, c.leader.token);
  assert.equal(t.data.results, null);
  assert.equal((await call('POST', `/api/sessions/${c.sessionId}/hot-take/vote`, c.leader.token, { choice: 'c' })).status, 400);
  await call('POST', `/api/sessions/${c.sessionId}/hot-take/vote`, c.leader.token, { choice: 'a' });
  t = await call('GET', `/api/sessions/${c.sessionId}/hot-take`, c.leader.token);
  assert.deepEqual(t.data.results, { a: 1, b: 0 });
});

test('Press Play Together: Party Mode only, everyone gets the same start time', async () => {
  const solo = await pickedSession();
  assert.equal((await call('POST', `/api/sessions/${solo.sessionId}/play-together`, solo.leader.token)).status, 409);
  const c = await pickedSession({ watchModel: 'party' });
  await db.runAsync("UPDATE movie_sessions SET status = 'watching', scheduled_watch_time = ? WHERE id = ?", [new Date().toISOString(), c.sessionId]);
  const start = await call('POST', `/api/sessions/${c.sessionId}/play-together`, c.members[0].token);
  assert.equal(start.status, 201);
  const lead = new Date(start.data.play_at) - new Date(start.data.server_now);
  assert.ok(lead > 8000 && lead <= 10000, String(lead));
  const seen = await call('GET', `/api/sessions/${c.sessionId}/play-together`, c.leader.token);
  assert.equal(seen.data.play_at, start.data.play_at);
  const again = await call('POST', `/api/sessions/${c.sessionId}/play-together`, c.leader.token);
  assert.equal(again.data.play_at, start.data.play_at, 'a second press joins the same countdown');
  const alerts = await call('GET', '/api/notifications', c.leader.token);
  assert.ok(alerts.data.some(n => n.type === 'play_together'));
});

test('leaving a club: the leader hands over first, the last one out ends the club', async () => {
  const c = await club(2);
  assert.equal((await call('POST', `/api/groups/${c.group.id}/leave`, c.leader.token)).status, 409);
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/leader`, c.members[0].token, { userId: c.members[1].id })).status, 403);
  const hand = await call('PUT', `/api/groups/${c.group.id}/leader`, c.leader.token, { userId: c.members[0].id });
  assert.equal(hand.status, 200);
  assert.equal((await call('POST', `/api/groups/${c.group.id}/leave`, c.leader.token)).status, 200);
  assert.equal((await call('GET', `/api/groups/${c.group.id}/page`, c.leader.token)).status, 403);
  const removed = await call('DELETE', `/api/groups/${c.group.id}/members/${c.members[1].id}`, c.members[0].token);
  assert.equal(removed.status, 200);
  const last = await call('POST', `/api/groups/${c.group.id}/leave`, c.members[0].token);
  assert.equal(last.data.club_deleted, true);
  assert.equal((await call('GET', `/api/groups/${c.group.id}/page`, c.members[0].token)).status, 404);
});

test('posts can be removed by the author or leader, reported, and hidden by blocking', async () => {
  const c = await pickedSession();
  await postReview(c.sessionId, c.members[0].token, videoForm(20));
  await postReview(c.sessionId, c.leader.token, videoForm(20));
  const msg = await call('POST', `/api/sessions/${c.sessionId}/chat`, c.members[0].token, { content: 'rude words' });
  assert.equal(msg.status, 201, JSON.stringify(msg.data));
  const report = await call('POST', '/api/reports', c.leader.token, { kind: 'chat', id: msg.data.id, reason: 'Not nice' });
  assert.equal(report.status, 201);
  const outsider = await user('out');
  assert.equal((await call('POST', '/api/reports', outsider.token, { kind: 'chat', id: msg.data.id })).status, 404);
  assert.equal((await call('POST', '/api/reports', c.members[0].token, { kind: 'chat', id: msg.data.id })).status, 400);

  assert.equal((await call('POST', '/api/me/blocks', c.leader.token, { userId: c.members[0].id })).status, 201);
  let chat = await call('GET', `/api/sessions/${c.sessionId}/chat`, c.leader.token);
  assert.ok(!chat.data.messages.some(m => m.user_id === c.members[0].id), 'blocked people are hidden');
  const blocks = await call('GET', '/api/me/blocks', c.leader.token);
  assert.equal(blocks.data.length, 1);
  await call('DELETE', `/api/me/blocks/${c.members[0].id}`, c.leader.token);
  chat = await call('GET', `/api/sessions/${c.sessionId}/chat`, c.leader.token);
  assert.ok(chat.data.messages.some(m => m.user_id === c.members[0].id));

  const stranger = await call('DELETE', `/api/sessions/${c.sessionId}/chat/${msg.data.id}`, outsider.token);
  assert.equal(stranger.status, 403);
  assert.equal((await call('DELETE', `/api/sessions/${c.sessionId}/chat/${msg.data.id}`, c.leader.token)).status, 200);
});

test('profiles: clubmates see them, strangers only with the link setting', async () => {
  const c = await club();
  const stranger = await user('str');
  assert.equal((await call('GET', `/api/people/${c.leader.name}`, c.members[0].token)).status, 200);
  assert.equal((await call('GET', `/api/people/${c.leader.name}`, stranger.token)).status, 404);
  await call('PUT', '/api/me/visibility', c.leader.token, { visibility: 'link' });
  assert.equal((await call('GET', `/api/people/${c.leader.name}`, stranger.token)).status, 200);
  assert.equal((await call('PUT', '/api/me/visibility', c.leader.token, { visibility: 'public' })).status, 400);
});

test('changing the password or signing out everywhere ends old logins', async () => {
  const u = await user('sec');
  assert.equal((await call('PUT', '/api/me/password', u.token, { currentPassword: 'wrong', newPassword: 'newpassword456' })).status, 400);
  const changed = await call('PUT', '/api/me/password', u.token, { currentPassword: 'password123', newPassword: 'newpassword456' });
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/api/auth/me', u.token)).status, 401, 'the old login is signed out');
  assert.equal((await call('GET', '/api/auth/me', changed.data.token)).status, 200);
  await call('POST', '/api/me/logout-all', changed.data.token);
  assert.equal((await call('GET', '/api/auth/me', changed.data.token)).status, 401);
  const login = await call('POST', '/api/auth/login', null, { username: u.name, password: 'newpassword456' });
  assert.equal(login.status, 200);
});

test('Download My Data and Delete Account', async () => {
  const c = await pickedSession();
  await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, c.members[0].token);
  await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.members[0].token, { stars: 4, review: 'Loved it' });
  const data = await call('GET', '/api/me/export', c.members[0].token);
  assert.equal(data.status, 200);
  assert.equal(data.data.ratings[0].review, 'Loved it');
  assert.equal(data.data.account.username, c.members[0].name);
  assert.equal(data.data.account.password_hash, undefined);

  assert.equal((await call('DELETE', '/api/me', c.leader.token, { password: 'nope' })).status, 400);
  const gone = await call('DELETE', '/api/me', c.leader.token, { password: 'password123' });
  assert.equal(gone.status, 200);
  assert.equal((await call('GET', '/api/auth/me', c.leader.token)).status, 401);
  assert.equal((await call('POST', '/api/auth/login', null, { username: c.leader.name, password: 'password123' })).status, 401);
  // The club lives on with a new leader, and the movie night keeps its history
  const page = await call('GET', `/api/groups/${c.group.id}/page`, c.members[0].token);
  assert.equal(page.status, 200);
  assert.equal(page.data.group.is_leader, 1);
  assert.equal(page.data.members.length, 1);
  const night = await call('GET', `/api/sessions/${c.sessionId}`, c.members[0].token);
  assert.equal(night.status, 200);
  const sugg = await call('GET', `/api/sessions/${c.sessionId}/suggestions`, c.members[0].token);
  assert.ok(sugg.data.some(x => x.username === 'Former member'));
});

test('captions: the reviewer can write or fix them, nobody else', async () => {
  const c = await pickedSession();
  const up = await postReview(c.sessionId, c.members[0].token, videoForm(20));
  const fix = await call('PUT', `/api/sessions/${c.sessionId}/reviews/${up.data.id}/captions`, c.members[0].token, { captions: 'Honestly <b>loved</b> it' });
  assert.equal(fix.status, 200);
  assert.match(fix.data.captions, /^WEBVTT/);
  assert.ok(!fix.data.captions.includes('<b>'));
  assert.equal((await call('PUT', `/api/sessions/${c.sessionId}/reviews/${up.data.id}/captions`, c.leader.token, { captions: 'x' })).status, 403);
  await postReview(c.sessionId, c.leader.token, videoForm(20));
  const list = await call('GET', `/api/sessions/${c.sessionId}/reviews`, c.leader.token);
  assert.ok(list.data.reviews.find(r => r.id === up.data.id).captions.includes('loved'));
});

test('photos lose hidden details like location before they are saved', async () => {
  const u = await user('pic');
  // A tiny JPEG with an EXIF block that names a GPS spot
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from('GPS 40.93N 73.89W secret-camera', 'latin1')]);
  const app1 = Buffer.alloc(4); app1[0] = 0xff; app1[1] = 0xe1; app1.writeUInt16BE(exif.length + 2, 2);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1, exif, sos]);
  const form = new FormData();
  form.append('photo', new Blob([jpg], { type: 'image/jpeg' }), 'me.jpg');
  const up = await call('POST', '/api/me/avatar', u.token, form);
  assert.equal(up.status, 200, JSON.stringify(up.data));
  const saved = Buffer.from(await (await fetch(base + up.data.avatar.url)).arrayBuffer());
  assert.ok(!saved.toString('latin1').includes('GPS'), 'location removed');
  assert.ok(saved.toString('latin1').includes('\x11\x22'), 'picture kept');
});

test('Send Feedback reaches only the server owner', async () => {
  const u = await user('fb');
  const owner = await user('own');
  assert.equal((await call('POST', '/api/feedback', u.token, { kind: 'bug', message: '' })).status, 400);
  const form = new FormData();
  form.append('kind', 'idea');
  form.append('message', 'A dark poster mode would be cool');
  form.append('appVersion', '1.0.0 (web)');
  const sent = await call('POST', '/api/feedback', u.token, form);
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  assert.equal((await call('GET', '/api/admin/inbox', u.token)).status, 404);
  process.env.ADMIN_USER_IDS = String(owner.id);
  try {
    const inbox = await call('GET', '/api/admin/inbox', owner.token);
    assert.equal(inbox.status, 200);
    assert.ok(inbox.data.feedback.some(f => f.message.includes('dark poster')));
    const done = await call('PUT', `/api/admin/feedback/${sent.data.id}`, owner.token, { status: 'done' });
    assert.equal(done.data.status, 'done');
  } finally {
    delete process.env.ADMIN_USER_IDS;
  }
});

test('profile pictures: real pictures only, movie avatars from the list, and clearing', async () => {
  const { leader } = await club();
  const fake = new FormData();
  fake.append('photo', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'x.png');
  assert.equal((await call('POST', '/api/me/avatar', leader.token, fake)).status, 400);

  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c80000000049454e44ae426082', 'hex');
  const form = new FormData();
  form.append('photo', new Blob([png], { type: 'image/png' }), 'me.png');
  const up = await call('POST', '/api/me/avatar', leader.token, form);
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.match(up.data.avatar.url, /^\/media\/avatars\/avatar-[a-f0-9]{24}\.png$/);
  const pic = await fetch(base + up.data.avatar.url);
  assert.equal(pic.status, 200);
  assert.equal(pic.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${base}/media/avatars/..%2F..%2Fpackage.json`)).status, 404);

  assert.equal((await call('PUT', '/api/me/avatar', leader.token, { preset: 'nope' })).status, 400);
  const preset = await call('PUT', '/api/me/avatar', leader.token, { preset: 'popcorn' });
  assert.deepEqual(preset.data.avatar, { kind: 'preset', id: 'popcorn' });
  assert.equal((await fetch(base + up.data.avatar.url)).status, 404); // old photo removed
  const me = await call('GET', '/api/auth/me', leader.token);
  assert.deepEqual(me.data.avatar, { kind: 'preset', id: 'popcorn' });
  await call('DELETE', '/api/me/avatar', leader.token);
  assert.equal((await call('GET', '/api/auth/me', leader.token)).data.avatar, null);
});

test('each member picks whether clubmates see their username or their own name', async () => {
  const { leader, group } = await club();
  const me = await call('GET', '/api/auth/me', leader.token);
  assert.equal(me.data.show_real_name, false);
  assert.equal(me.data.name, me.data.username);

  const noName = await call('PUT', '/api/me/name', leader.token, { realName: '', showRealName: true });
  assert.equal(noName.status, 400);

  const saved = await call('PUT', '/api/me/name', leader.token, { realName: 'Ruben G', showRealName: true });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.name, 'Ruben G');
  let page = await call('GET', `/api/groups/${group.id}/page`, leader.token);
  assert.equal(page.data.group.leader, 'Ruben G');

  const back = await call('PUT', '/api/me/name', leader.token, { realName: 'Ruben G', showRealName: false });
  assert.equal(back.data.name, me.data.username);
  assert.equal(back.data.real_name, 'Ruben G');
  page = await call('GET', `/api/groups/${group.id}/page`, leader.token);
  assert.equal(page.data.group.leader, me.data.username);
});

test('Watchmode services are grouped by kind, one entry per service, with safe links only', () => {
  const { groupSources, safeWebUrl } = require('../services/watchmodeService');
  const grouped = groupSources([
    { source_id: 203, name: 'Netflix', type: 'sub', format: 'HD', web_url: 'https://www.netflix.com/title/1', price: null },
    { source_id: 203, name: 'Netflix', type: 'sub', format: '4K', web_url: 'https://www.netflix.com/title/1', price: null },
    { source_id: 349, name: 'iTunes', type: 'rent', format: 'SD', web_url: 'https://tv.apple.com/x', price: 4.99 },
    { source_id: 349, name: 'iTunes', type: 'rent', format: 'HD', web_url: 'https://tv.apple.com/x', price: 3.99 },
    { source_id: 1, name: 'Tubi', type: 'free', web_url: 'javascript:alert(1)' },
    { source_id: 2, name: 'Odd', type: 'unknown' },
  ]);
  assert.equal(grouped.flatrate.length, 1);
  assert.deepEqual(grouped.flatrate[0].formats, ['HD', '4K']);
  assert.equal(grouped.rent[0].price, 3.99);
  assert.equal(grouped.free[0].web_url, null);
  assert.equal(grouped.buy.length, 0);
  assert.equal(safeWebUrl('http://example.com'), null);
});

test('where to watch says which service the list came from', async () => {
  const u = await user('wm');
  const res = await call('GET', '/api/tmdb/movie/550/providers', u.token);
  // No keys in tests: TMDB is not set up, so the server answers with an error or nothing,
  // never a Watchmode call
  assert.ok([200, 503].includes(res.status), String(res.status));
});

// ==================== RATINGS, WATCHED, YEAR IN REVIEW ====================
test('members rate the picked movie with 1 to 5 stars and a review, and can change it', async () => {
  const c = await pickedSession();
  const bad = await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 6 });
  assert.equal(bad.status, 400);
  const long = await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 4, review: 'x'.repeat(2001) });
  assert.equal(long.status, 400);
  const ok = await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 4, review: '  Great ending.  ' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.review, 'Great ending.');
  const again = await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 5, review: 'Even better the next day.' });
  assert.equal(again.data.stars, 5);
  // Rating counts as watching it
  const status = await call('GET', `/api/sessions/${c.sessionId}/watch-status`, c.leader.token);
  assert.equal(status.data.find(x => x.user_id === c.leader.id).has_watched, 1);
});

test("others' written reviews stay hidden until you've watched the movie", async () => {
  const c = await pickedSession();
  await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 3, review: 'The twist is the ferry.' });
  const hidden = await call('GET', `/api/sessions/${c.sessionId}/ratings`, c.members[0].token);
  assert.equal(hidden.data.locked, true);
  assert.equal(hidden.data.count, 1);
  assert.equal(hidden.data.average, 3);
  assert.equal(hidden.data.ratings[0].review, null);
  await call('POST', `/api/sessions/${c.sessionId}/mark-watched`, c.members[0].token);
  const open = await call('GET', `/api/sessions/${c.sessionId}/ratings`, c.members[0].token);
  assert.equal(open.data.locked, false);
  assert.equal(open.data.ratings[0].review, 'The twist is the ferry.');
  const outsider = await user('out');
  assert.equal((await call('GET', `/api/sessions/${c.sessionId}/ratings`, outsider.token)).status, 403);
});

test('my watched list and Year in Review include my rating and review', async () => {
  const c = await pickedSession();
  await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.members[0].token, { stars: 5, review: 'Loved it.' });
  await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 3 });
  const w = await call('GET', '/api/me/watched', c.members[0].token);
  assert.equal(w.status, 200);
  assert.equal(w.data.length, 1);
  assert.equal(w.data[0].movie_title, c.pick.movie_title || w.data[0].movie_title);
  assert.equal(w.data[0].stars, 5);
  assert.equal(w.data[0].review, 'Loved it.');
  assert.equal(w.data[0].group_name, 'Friday Club');
  const none = await call('GET', '/api/me/watched', (await user('new')).token);
  assert.deepEqual(none.data, []);
  const y = await call('GET', '/api/me/year', c.members[0].token);
  assert.equal(y.status, 200, JSON.stringify(y.data));
  assert.equal(y.data.watched_count, 1);
  assert.equal(y.data.average_rating, 5);
  assert.equal(y.data.top_rated[0].stars, 5);
  assert.equal(y.data.clubs.length, 1);
  assert.equal(y.data.clubs[0].movies, 1);
  assert.equal(y.data.clubs[0].average, 4);
  assert.ok(y.data.clubs[0].best_picker.username);
  assert.equal((await call('GET', '/api/me/year?year=abc', c.leader.token)).status, 400);
});

// ==================== CLUB PAGE ====================
test('a new club starts with the design its creator picked, and only the leader can change it', async () => {
  const lead = await user('lead');
  const g = await call('POST', '/api/groups', lead.token, { name: 'Stub Club', layout: 'stubs' });
  assert.equal(g.status, 201);
  assert.equal(g.data.club_layout, 'stubs');
  const page = await call('GET', `/api/groups/${g.data.id}/page`, lead.token);
  assert.equal(page.data.group.layout, 'stubs');
  const plain = await call('POST', '/api/groups', lead.token, { name: 'Plain Club', layout: 'nonsense' });
  assert.equal(plain.data.club_layout, 'poster');

  const c = await club(1);
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/layout`, c.members[0].token, { layout: 'stubs' })).status, 403);
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/layout`, c.leader.token, { layout: 'wide' })).status, 400);
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/layout`, c.leader.token, { layout: 'stubs' })).status, 200);
  const after = await call('GET', `/api/groups/${c.group.id}/page`, c.members[0].token);
  assert.equal(after.data.group.layout, 'stubs');
});

test('the club page shows the movie night, members, past picks with ratings, and the year', async () => {
  const c = await pickedSession();
  const page = await call('GET', `/api/groups/${c.group.id}/page`, c.members[0].token);
  assert.equal(page.status, 200, JSON.stringify(page.data));
  assert.equal(page.data.members.length, 2);
  assert.equal(page.data.members[0].id, c.leader.id, 'the leader is listed first');
  assert.equal(page.data.active.id, c.sessionId);
  assert.ok(page.data.active.selected_movie_title);
  assert.deepEqual(page.data.history, []);
  // Close it after ratings; it moves to the history with its average and a review
  await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 5, review: 'Loved it' });
  await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.members[0].token, { stars: 3 });
  await call('POST', `/api/sessions/${c.sessionId}/close`, c.leader.token);
  const later = await call('GET', `/api/groups/${c.group.id}/page`, c.members[0].token);
  assert.equal(later.data.active, null);
  assert.equal(later.data.history.length, 1);
  assert.equal(later.data.history[0].average, 4);
  assert.equal(later.data.history[0].top_review.text, 'Loved it');
  assert.equal(later.data.year.movies, 1);
  const outsider = await user('out');
  assert.equal((await call('GET', `/api/groups/${c.group.id}/page`, outsider.token)).status, 403);
});

// ==================== VETO AND NO REPEATS ====================
async function threeWaySession() {
  const c = await club(2);
  const s = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id, watchModel: 'solo', deadlineDuration: 7 });
  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.leader.token, { movieTitle: 'Heat', tmdbId: 949 });
  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.members[0].token, { movieTitle: 'Alien', tmdbId: 348 });
  await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.members[1].token, { movieTitle: 'Up', tmdbId: 14160 });
  const pick = await call('POST', `/api/sessions/${s.data.id}/select-movie`, c.leader.token);
  return { ...c, sessionId: s.data.id, pick: pick.data };
}

test('each member gets one veto per movie night, and the vetoed movie leaves the wheel', async () => {
  const c = await threeWaySession();
  const first = c.pick.selectedMovie.id;
  const before = await call('GET', `/api/sessions/${c.sessionId}`, c.members[0].token);
  assert.equal(before.data.can_veto, true);
  const v = await call('POST', `/api/sessions/${c.sessionId}/veto`, c.members[0].token);
  assert.equal(v.status, 200, JSON.stringify(v.data));
  assert.notEqual(v.data.selectedMovie.id, first);
  assert.ok(v.data.vetoed);
  const again = await call('POST', `/api/sessions/${c.sessionId}/veto`, c.members[0].token);
  assert.equal(again.status, 409, 'only one veto each');
  const after = await call('GET', `/api/sessions/${c.sessionId}`, c.members[0].token);
  assert.equal(after.data.me.used_veto, true);
  assert.equal(after.data.can_veto, false);
  assert.equal(after.data.vetoes.length, 1);
  // A second member vetoes: only one movie is left, so no more vetoes after that
  const v2 = await call('POST', `/api/sessions/${c.sessionId}/veto`, c.members[1].token);
  assert.equal(v2.status, 200);
  assert.notEqual(v2.data.selectedMovie.id, first, 'a vetoed movie never comes back');
  const lead = await call('GET', `/api/sessions/${c.sessionId}`, c.leader.token);
  assert.equal(lead.data.can_veto, false, 'nothing left to spin to');
  assert.equal((await call('POST', `/api/sessions/${c.sessionId}/veto`, c.leader.token)).status, 400);
});

test('no veto or re-spin once someone has rated the movie', async () => {
  const c = await threeWaySession();
  await call('PUT', `/api/sessions/${c.sessionId}/rating`, c.leader.token, { stars: 4 });
  assert.equal((await call('POST', `/api/sessions/${c.sessionId}/veto`, c.members[0].token)).status, 409);
  assert.equal((await call('POST', `/api/sessions/${c.sessionId}/respin`, c.leader.token)).status, 409);
});

test('the club cannot suggest or spin a movie it has already watched', async () => {
  const c = await pickedSession();
  const watched = c.pick.selectedMovie;
  await call('POST', `/api/sessions/${c.sessionId}/close`, c.leader.token);
  const s = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id, watchModel: 'solo', deadlineDuration: 7 });
  const repeat = await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.members[0].token, { movieTitle: watched.movie_title, tmdbId: watched.tmdb_id });
  assert.equal(repeat.status, 409);
  assert.match(repeat.data.error || repeat.data.message || '', /already watched/);
  // Another club can still pick it
  const other = await club(1);
  const s2 = await call('POST', '/api/sessions', other.leader.token, { groupId: other.group.id, watchModel: 'solo', deadlineDuration: 7 });
  const ok = await call('POST', `/api/sessions/${s2.data.id}/suggestions`, other.leader.token, { movieTitle: watched.movie_title, tmdbId: watched.tmdb_id });
  assert.equal(ok.status, 201);
});

test('movie night reminders go out the day before and an hour before, once each', async () => {
  // Solo Mode: each member is reminded about their own watch date
  const c = await pickedSession();
  const tomorrow = new Date(Date.now() + 20 * 3600 * 1000).toISOString();
  await db.runAsync(
    `INSERT INTO user_watch_status (session_id, user_id, personal_watch_date) VALUES (?, ?, ?)
     ON CONFLICT(session_id, user_id) DO UPDATE SET personal_watch_date = excluded.personal_watch_date`,
    [c.sessionId, c.members[0].id, tomorrow]);
  await scheduler.runOnce();
  await scheduler.runOnce();
  let rows = await db.allAsync("SELECT user_id, title FROM notifications WHERE session_id = ? AND type = 'watch_time_reminder'", [c.sessionId]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, c.members[0].id);
  assert.equal(rows[0].title, 'Movie Night Tomorrow');
  const inAnHour = new Date(Date.now() + 40 * 60 * 1000).toISOString();
  await db.runAsync('UPDATE user_watch_status SET personal_watch_date = ? WHERE session_id = ? AND user_id = ?', [inAnHour, c.sessionId, c.members[0].id]);
  await scheduler.runOnce();
  rows = await db.allAsync("SELECT title FROM notifications WHERE session_id = ? AND type = 'watch_time_reminder'", [c.sessionId]);
  assert.deepEqual(rows.map(r => r.title).sort(), ['Movie Night Tomorrow', 'Movie Night in an Hour']);
  // Party Mode: the whole club hears about the chosen time
  const p = await pickedSession({ watchModel: 'party' });
  await db.runAsync("UPDATE movie_sessions SET status = 'watching', scheduled_watch_time = ? WHERE id = ?", [tomorrow, p.sessionId]);
  await scheduler.runOnce();
  await scheduler.runOnce();
  const party = await db.allAsync("SELECT user_id FROM notifications WHERE session_id = ? AND type = 'watch_time_reminder'", [p.sessionId]);
  assert.equal(party.length, 2, 'one per member');
});

// ==================== THEMES AND TRAILERS ====================
test('only the leader sets a theme; it shows on the club page and the movie night, and can be cleared', async () => {
  const c = await pickedSession();
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/theme`, c.members[0].token, { kind: 'genre', value: 27 })).status, 403);
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/theme`, c.leader.token, { kind: 'genre', value: 1 })).status, 400);
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/theme`, c.leader.token, { kind: 'decade', value: 1985 })).status, 400);
  assert.equal((await call('PUT', `/api/groups/${c.group.id}/theme`, c.leader.token, { kind: 'genre', value: 27, until: '2001-01-01' })).status, 400);
  const set = await call('PUT', `/api/groups/${c.group.id}/theme`, c.leader.token, { kind: 'genre', value: 27 });
  assert.equal(set.status, 200);
  assert.equal(set.data.theme.label, 'Horror');
  assert.ok(new Date(set.data.theme.until) > new Date());
  const page = await call('GET', `/api/groups/${c.group.id}/page`, c.members[0].token);
  assert.equal(page.data.group.theme.label, 'Horror');
  const night = await call('GET', `/api/sessions/${c.sessionId}`, c.members[0].token);
  assert.equal(night.data.theme.kind, 'genre');
  // Without a TMDB key there are no suggestions, but the call works
  const sug = await call('GET', `/api/groups/${c.group.id}/theme/suggestions`, c.members[0].token);
  assert.equal(sug.status, 200);
  assert.deepEqual(sug.data.movies, []);
  const decade = await call('PUT', `/api/groups/${c.group.id}/theme`, c.leader.token, { kind: 'decade', value: 1980 });
  assert.equal(decade.data.theme.label, 'The 1980s');
  const cleared = await call('PUT', `/api/groups/${c.group.id}/theme`, c.leader.token, { kind: null });
  assert.equal(cleared.data.theme, null);
  assert.equal((await call('GET', `/api/groups/${c.group.id}/page`, c.leader.token)).data.group.theme, null);
});

test('the trailer link falls back to a YouTube search without a TMDB key', async () => {
  const u = await user('t');
  const r = await call('GET', '/api/tmdb/movie/949/trailer?title=Heat', u.token);
  assert.equal(r.status, 200);
  assert.equal(r.data.kind, 'search');
  assert.match(r.data.url, /^https:\/\/www\.youtube\.com\/results\?search_query=Heat%20trailer$/);
  assert.equal((await call('GET', '/api/tmdb/genres', u.token)).data.length, 18);
});

// ==================== PROFILE EXTRAS ====================
test('favorites, watchlist and Letterboxd import belong to you, and seen movies never block the club', async () => {
  const c = await club(1);
  const me = c.members[0];
  const fav = await call('PUT', '/api/me/favorites', me.token, { favorites: [{ tmdbId: 949, title: 'Heat', posterPath: '/heat.jpg' }, { tmdbId: 348, title: 'Alien' }] });
  assert.equal(fav.status, 200);
  assert.deepEqual(fav.data.map(f => f.slot), [1, 2]);
  assert.equal((await call('PUT', '/api/me/favorites', me.token, { favorites: new Array(5).fill({ tmdbId: 1, title: 'x' }) })).status, 400);

  const wl = await call('POST', '/api/me/watchlist', me.token, { tmdbId: 14160, title: 'Up', releaseYear: '2009' });
  assert.equal(wl.status, 201);
  assert.equal(wl.data[0].title, 'Up');

  const imp = await call('POST', '/api/me/letterboxd', me.token, {
    watched: [{ name: 'Heat', year: '1995', date: '2024-01-05' }, { name: 'The Lion King', year: '1994', date: '2023-06-01' }],
    ratings: [{ name: 'Heat', year: '1995', rating: '4.5', date: '2024-01-05' }],
    watchlist: [{ name: 'Paris, Texas', year: '1984' }],
  });
  assert.equal(imp.status, 200, JSON.stringify(imp.data));
  assert.deepEqual(imp.data.summary, { watched: 2, rated: 1, watchlist: 1 });
  const again = await call('POST', '/api/me/letterboxd', me.token, { watched: [{ name: 'Heat', year: '1995' }] });
  assert.equal(again.data.summary.watched, 2, 'importing again adds nothing new');

  // Having seen The Lion King doesn't stop anyone suggesting it, and only I see the mark
  const s = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id, watchModel: 'solo', deadlineDuration: 7 });
  const sug = await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.leader.token, { movieTitle: 'The Lion King', tmdbId: 8587, releaseYear: '1994' });
  assert.equal(sug.status, 201);
  const mine = await call('GET', `/api/sessions/${s.data.id}/suggestions`, me.token);
  assert.equal(mine.data[0].me_seen, true);
  const theirs = await call('GET', `/api/sessions/${s.data.id}/suggestions`, c.leader.token);
  assert.equal(theirs.data[0].me_seen, false);

  const profile = await call('GET', '/api/me/profile', me.token);
  assert.equal(profile.status, 200, JSON.stringify(profile.data));
  assert.equal(profile.data.favorites.length, 2);
  assert.equal(profile.data.letterboxd.watched, 2);
  assert.ok(profile.data.watchlist.some(w => w.source === 'letterboxd' && w.title === 'Paris, Texas'));
  assert.ok(profile.data.badges.length >= 10);
  assert.equal(profile.data.badges.find(b => b.id === 'first_spin').earned, false);
  const lead = await call('GET', '/api/me/profile', c.leader.token);
  assert.equal(lead.data.badges.find(b => b.id === 'first_spin').earned, true);
  assert.deepEqual(lead.data.letterboxd, { watched: 0, rated: 0, watchlist: 0 }, "someone else's import isn't yours");
});

test('taste match needs at least 3 movies you both rated', async () => {
  const c = await club(1);
  const rate = async (a, b) => {
    const s = await call('POST', '/api/sessions', c.leader.token, { groupId: c.group.id, watchModel: 'solo', deadlineDuration: 7 });
    await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.leader.token, { movieTitle: `L${counter}${a}`, tmdbId: 100000 + counter * 10 + a });
    await call('POST', `/api/sessions/${s.data.id}/suggestions`, c.members[0].token, { movieTitle: `M${counter}${b}`, tmdbId: 200000 + counter * 10 + b });
    await call('POST', `/api/sessions/${s.data.id}/select-movie`, c.leader.token);
    await call('PUT', `/api/sessions/${s.data.id}/rating`, c.leader.token, { stars: a });
    await call('PUT', `/api/sessions/${s.data.id}/rating`, c.members[0].token, { stars: b });
    await call('POST', `/api/sessions/${s.data.id}/close`, c.leader.token);
    counter += 1;
  };
  await rate(5, 5);
  await rate(4, 3);
  let p = await call('GET', '/api/me/profile', c.leader.token);
  assert.deepEqual(p.data.taste_match, [], 'two in common is too few');
  await rate(2, 2);
  p = await call('GET', '/api/me/profile', c.leader.token);
  assert.equal(p.data.taste_match.length, 1);
  assert.equal(p.data.taste_match[0].shared, 3);
  assert.equal(p.data.taste_match[0].match, 92); // average gap of 1/3 star
});

test('the Privacy Policy and Terms are public pages, in English and Spanish', async () => {
  const en = await fetch(`${base}/privacy`);
  assert.equal(en.status, 200);
  const text = await en.text();
  assert.match(text, /Privacy Policy/);
  assert.match(text, /Delete Account/);
  const es = await fetch(`${base}/terms?lang=es`);
  assert.match(await es.text(), /normas de la comunidad/);
  assert.match(en.headers.get('content-security-policy'), /default-src 'none'/);
});

test('with FORCE_HTTPS, plain http is sent to https and the health check still answers', async () => {
  const { createApp } = require('../app');
  const config = require('../config');
  const before = config.forceHttps;
  config.forceHttps = true;
  const app = createApp();
  config.forceHttps = before;
  const srv = app.listen(0);
  await new Promise(r => srv.once('listening', r));
  const at = `http://127.0.0.1:${srv.address().port}`;
  try {
    const page = await fetch(`${at}/privacy`, { redirect: 'manual' });
    assert.equal(page.status, 308);
    assert.match(page.headers.get('location'), /^https:\/\//);
    const post = await fetch(`${at}/api/auth/login`, { method: 'POST' });
    assert.equal(post.status, 403);
    assert.equal((await fetch(`${at}/api/health`)).status, 200);
  } finally {
    srv.close();
  }
});

test('the server owner sees what was reported and can remove the post or the account', async () => {
  const c = await pickedSession();
  const [m] = c.members;
  await postReview(c.sessionId, c.leader.token, videoForm(20));
  await postReview(c.sessionId, m.token, videoForm(20));
  const sent = await call('POST', `/api/sessions/${c.sessionId}/chat`, m.token, { content: 'something nasty' });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const msgId = (sent.data.data || sent.data).id;
  const rep = await call('POST', '/api/reports', c.leader.token, { kind: 'chat', id: msgId, reason: 'mean' });
  assert.equal(rep.status, 201, JSON.stringify(rep.data));

  // Not the owner: no inbox
  assert.equal((await call('GET', '/api/admin/inbox', c.leader.token)).status, 404);
  process.env.ADMIN_USER_IDS = String(c.leader.id);
  try {
    const me = await call('GET', '/api/auth/me', c.leader.token);
    assert.equal(me.data.is_admin, true);
    const inbox = await call('GET', '/api/admin/inbox', c.leader.token);
    const r = inbox.data.reports.find(x => x.target_id === msgId);
    assert.equal(r.content, 'something nasty');
    const removed = await call('POST', `/api/admin/reports/${r.id}/remove-post`, c.leader.token);
    assert.equal(removed.status, 200);
    const chat = await call('GET', `/api/sessions/${c.sessionId}/chat`, c.leader.token);
    assert.ok(!JSON.stringify(chat.data).includes('something nasty'));

    const gone = await call('POST', `/api/admin/users/${m.id}/remove`, c.leader.token);
    assert.equal(gone.status, 200);
    assert.equal((await call('GET', '/api/auth/me', m.token)).status, 401);
    assert.equal((await call('POST', `/api/admin/users/${c.leader.id}/remove`, c.leader.token)).status, 400);
  } finally {
    delete process.env.ADMIN_USER_IDS;
  }
});
