const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');

const config = require('./config');
const db = require('./database');
const { authenticateToken } = require('./middleware/auth');
const { displayName } = require('./services/names');
const watchmodeService = require('./services/watchmodeService');
const tmdbService = require('./services/tmdbService');
const notificationService = require('./services/notificationService');
const calendarService = require('./services/calendarService');
const links = require('./services/linkTokens');
const { getVideoDuration } = require('./services/videoDuration');

const { NOTIFICATION_TYPES } = notificationService;
const WATCH_MODELS = ['solo', 'party'];
const DEADLINE_DAYS = [7, 14, 21];
const OPEN_STATUSES = ['collecting_suggestions', 'voting', 'watching'];

// ==================== HELPERS ====================

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Wraps async route handlers so thrown errors reach the error middleware
const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function toId(value, name = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `Invalid ${name}`);
  return n;
}

// A failed notification must never break the action that triggered it
async function notify(fn) {
  try {
    await fn();
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}

function removeUpload(file) {
  if (file && file.path) fs.unlink(file.path, () => {});
}

// Invite links end in a random 10-character token (letters and digits, case matters),
// like Discord's. Nobody types it, so it can be long enough that guessing is hopeless.
const TOKEN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
function generateInviteCode() {
  // randomInt draws each character evenly; a byte modulo the alphabet would favor some
  return Array.from({ length: 10 }, () => TOKEN_CHARS[crypto.randomInt(TOKEN_CHARS.length)]).join('');
}

// Accepts a pasted link (https://host/join/TOKEN or reelsociety://join/TOKEN) or the token
function normalizeInviteCode(raw) {
  const text = String(raw || '').trim();
  const fromLink = text.match(/\/join\/([0-9A-Za-z-]+)/);
  return (fromLink ? fromLink[1] : text).replace(/[^0-9A-Za-z]/g, '').slice(0, 32);
}

// Clubs made before links kept their 8-character codes, stored in capitals
async function findGroupByInvite(token) {
  if (!token) return null;
  return (await db.getAsync('SELECT * FROM groups WHERE invite_code = ?', [token]))
    || (/^[0-9A-Fa-f]{8}$/.test(token) ? db.getAsync('SELECT * FROM groups WHERE invite_code = ?', [token.toUpperCase()]) : null);
}

// The link people share. It points at this API, which serves a small page with
// link-preview tags (for iMessage, Google Messages, WhatsApp and Messenger) and then
// sends the browser on to the web app's join screen.
function inviteUrl(code) {
  return `${config.publicApiUrl.replace(/\/+$/, '')}/join/${code}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function invitePreview(token) {
  const group = await findGroupByInvite(token);
  if (!group) return null;
  return db.getAsync(
    `SELECT g.id, g.name, g.invite_code, g.default_watch_model, u.username AS leader,
            (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) AS member_count,
            (SELECT s.movie_title FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
              WHERE ms.group_id = g.id AND ms.status != 'closed' ORDER BY ms.id DESC LIMIT 1) AS movie_title,
            (SELECT s.poster_path FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
              WHERE ms.group_id = g.id AND ms.status != 'closed' ORDER BY ms.id DESC LIMIT 1) AS poster_path
       FROM groups g JOIN users u ON u.id = g.created_by
      WHERE g.id = ?`,
    [group.id]
  );
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters long';
  // bcrypt only reads the first 72 bytes, so a longer password would not all count
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Password must be at most 72 characters long';
  if (!/[a-zA-Z]/.test(password)) return 'Password must contain at least one letter';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number';
  return null;
}

function validateUsername(username) {
  if (typeof username !== 'string' || username.length < 3 || username.length > 30) {
    return 'Username must be between 3 and 30 characters';
  }
  if (!/^[a-zA-Z0-9_]+$/.test(username)) return 'Username can only contain letters, numbers, and underscores';
  return null;
}

function signLogin(user) {
  return jwt.sign({ id: user.id, username: user.username, email: user.email }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: '7d',
  });
}

function parseFutureDate(value, { allowPastHours = 0 } = {}) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid date');
  if (d.getTime() < Date.now() - allowPastHours * 3600 * 1000) throw new HttpError(400, 'Date must be in the future');
  return d;
}

function withVideoUrl(row, userId) {
  return { ...row, video_url: row.video_path ? links.signMedia(row.video_path, userId) : null };
}

// Reads the uploaded video's length; falls back to the length the app reports
// for files that don't record it (browser WebM recordings)
function checkVideoLength(file, reportedSeconds) {
  let seconds = getVideoDuration(file.path);
  if (seconds == null && reportedSeconds !== undefined && reportedSeconds !== '') {
    const n = Number(reportedSeconds);
    if (Number.isFinite(n) && n > 0) seconds = n;
  }
  if (seconds == null) {
    throw new HttpError(400, 'Could not read the video length. Please record again or use an MP4 file.');
  }
  if (seconds > config.maxReviewSeconds + 1) {
    throw new HttpError(400, 'Videos can be at most 3 minutes long');
  }
  return Math.round(seconds * 10) / 10;
}

// ==================== ACCESS CHECKS ====================

async function loadMembership(groupId, userId) {
  const group = await db.getAsync('SELECT * FROM groups WHERE id = ?', [groupId]);
  if (!group) throw new HttpError(404, 'Group not found');
  const member = await db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [groupId, userId]);
  if (!member) throw new HttpError(403, 'Not a member of this group');
  return { group, isLeader: group.created_by === userId };
}

// Requires :groupId and membership; sets req.group and req.isLeader
const requireGroupMember = ah(async (req, res, next) => {
  const groupId = toId(req.params.groupId, 'group id');
  const { group, isLeader } = await loadMembership(groupId, req.user.id);
  req.group = group;
  req.isLeader = isLeader;
  next();
});

// Requires :sessionId and membership of its group; sets req.movieSession too
const requireSessionMember = ah(async (req, res, next) => {
  const sessionId = toId(req.params.sessionId, 'session id');
  const session = await db.getAsync('SELECT * FROM movie_sessions WHERE id = ?', [sessionId]);
  if (!session) throw new HttpError(404, 'Session not found');
  const { group, isLeader } = await loadMembership(session.group_id, req.user.id);
  req.movieSession = session;
  req.group = group;
  req.isLeader = isLeader;
  next();
});

function requireLeader(req, res, next) {
  if (!req.isLeader) return next(new HttpError(403, 'Only the group leader can do that'));
  next();
}

function requireStatus(...statuses) {
  return (req, res, next) => {
    if (!statuses.includes(req.movieSession.status)) {
      return next(new HttpError(409, `This can't be done while the session is ${req.movieSession.status.replace(/_/g, ' ')}`));
    }
    next();
  };
}

// ==================== APP ====================

function createApp() {
  const app = express();
  const uploadDir = config.uploadDir || path.join(__dirname, '../uploads/videos');
  fs.mkdirSync(uploadDir, { recursive: true });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.AUTH_RATE_LIMIT) || 10,
    message: { error: 'Too many attempts, please try again after 15 minutes' },
    standardHeaders: true,
    legacyHeaders: false,
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: Number(process.env.API_RATE_LIMIT) || 300,
    message: { error: 'Too many requests, please slow down' },
    standardHeaders: true,
    legacyHeaders: false,
  });

  let corsOrigin = true;
  if (config.corsOrigins.length) corsOrigin = config.corsOrigins;
  else if (config.nodeEnv === 'production') corsOrigin = [config.appUrl];

  app.disable('x-powered-by');
  // Behind a proxy or load balancer, set TRUST_PROXY (for example 1) so rate limits see each visitor's address
  if (process.env.TRUST_PROXY) {
    const hops = Number(process.env.TRUST_PROXY);
    app.set('trust proxy', Number.isInteger(hops) ? hops : process.env.TRUST_PROXY);
  }
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use('/api/', apiLimiter);
  app.use('/join/', apiLimiter);
  app.use('/static', express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));

  // Shared invite links land here. Message apps read the preview tags; people are sent
  // on to the web app's join screen, which asks them to sign in and shows the club.
  app.get('/join/:inviteCode', ah(async (req, res) => {
    const code = normalizeInviteCode(req.params.inviteCode);
    const club = code && await invitePreview(code);
    const target = `${config.appUrl.replace(/\/+$/, '')}/join/${code}`;
    const title = club ? `Join ${club.name} on Reel Society` : 'Reel Society invite';
    const members = club ? `${club.member_count} member${club.member_count === 1 ? '' : 's'}` : '';
    const description = club
      ? [members, club.movie_title ? `watching ${club.movie_title}` : 'a movie club'].join(' · ')
      : 'This invite link does not work any more. Ask for a new one.';
    const image = `${config.publicApiUrl.replace(/\/+$/, '')}/static/invite-card.png`;
    res.status(club ? 200 : 404).set('Cache-Control', 'no-store').type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Reel Society">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:image" content="${escapeHtml(image)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="${escapeHtml(inviteUrl(code))}">
<meta name="twitter:card" content="summary_large_image">
${club ? `<meta http-equiv="refresh" content="0;url=${escapeHtml(target)}">` : ''}
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0e;color:#f5f5f7;font:16px/1.5 -apple-system,system-ui,sans-serif;text-align:center}a{color:#4aa8e8}</style>
</head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>
${club ? `<p><a href="${escapeHtml(target)}">Open the invite</a></p>` : ''}</main></body></html>`);
  }));

  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, uploadDir),
      filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `video-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
      },
    }),
    limits: { fileSize: config.maxVideoBytes, files: 1 },
    fileFilter: (req, file, cb) => {
      const okExt = /^\.(mp4|mov|m4v|webm|mkv)$/.test(path.extname(file.originalname).toLowerCase());
      const okType = /^video\//.test(file.mimetype) || file.mimetype === 'application/octet-stream';
      if (okExt && okType) return cb(null, true);
      cb(new HttpError(400, 'Only MP4, MOV, WebM or MKV videos are allowed'));
    },
  });

  // ---------- health ----------
  app.get('/', (req, res) => res.json({ message: 'Reel Society API', version: '2.0.0' }));
  app.get('/api/health', (req, res) => res.json({ ok: true, tmdbConfigured: tmdbService.isConfigured() }));

  // ---------- signed media and calendar links (no login header) ----------
  app.get('/media/videos/:file', ah(async (req, res) => {
    const file = path.basename(req.params.file);
    if (file !== req.params.file || !links.verifyMedia(file, String(req.query.t || ''))) {
      throw new HttpError(403, 'This video link has expired. Reload the page to get a new one.');
    }
    const full = path.join(uploadDir, file);
    if (!fs.existsSync(full)) throw new HttpError(404, 'Video not found');
    res.set('Cache-Control', 'private, max-age=3600');
    res.sendFile(full);
  }));

  app.get('/calendar/:sessionId.ics', ah(async (req, res) => {
    const sessionId = toId(req.params.sessionId, 'session id');
    const token = links.verifyCalendar(sessionId, String(req.query.t || ''));
    if (!token) throw new HttpError(403, 'This calendar link is invalid or has expired');
    const session = await db.getAsync('SELECT * FROM movie_sessions WHERE id = ?', [sessionId]);
    if (!session) throw new HttpError(404, 'Session not found');
    await loadMembership(session.group_id, token.u);
    const eventData = await calendarService.prepareEventData(session, token.u);
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Content-Disposition', `inline; filename="movie-night-${sessionId}.ics"`);
    res.send(calendarService.generateICS(eventData));
  }));

  // ==================== AUTH ====================

  app.post('/api/auth/register', authLimiter, ah(async (req, res) => {
    const username = String(req.body.username || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const { password } = req.body;

    if (!username || !email || !password) throw new HttpError(400, 'All fields are required');
    const problem = validateUsername(username) || (!validateEmail(email) && 'Invalid email format') || validatePassword(password);
    if (problem) throw new HttpError(400, problem);

    const hash = await bcrypt.hash(password, 10);
    let result;
    try {
      result = await db.runAsync('INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)', [username, email, hash]);
    } catch (err) {
      if (/UNIQUE/.test(err.message)) throw new HttpError(400, 'Username or email already exists');
      throw err;
    }
    const user = { id: result.lastID, username, email };
    res.status(201).json({ message: 'User registered successfully', token: signLogin(user), user });
  }));

  app.post('/api/auth/login', authLimiter, ah(async (req, res) => {
    const username = String(req.body.username || '').trim();
    const { password } = req.body;
    if (!username || !password) throw new HttpError(400, 'Username and password are required');

    const user = await db.getAsync('SELECT * FROM users WHERE username = ? OR email = ?', [username, username.toLowerCase()]);
    const ok = user && (await bcrypt.compare(String(password), user.password_hash));
    if (!ok) throw new HttpError(401, 'Invalid username or password');

    const safeUser = { id: user.id, username: user.username, email: user.email };
    res.json({ message: 'Login successful', token: signLogin(safeUser), user: safeUser });
  }));

  app.get('/api/auth/me', authenticateToken, ah(async (req, res) => {
    const user = await db.getAsync('SELECT id, username, email FROM users WHERE id = ?', [req.user.id]);
    if (!user) throw new HttpError(401, 'Account not found');
    res.json(user);
  }));

  // ==================== TMDB ====================

  app.get('/api/tmdb/search', authenticateToken, ah(async (req, res) => {
    const query = String(req.query.query || '').trim().slice(0, 100);
    if (query.length < 2) return res.json([]);
    res.json(await tmdbService.searchMovies(query));
  }));

  app.get('/api/tmdb/movie/:tmdbId', authenticateToken, ah(async (req, res) => {
    res.json(await tmdbService.getMovieDetails(toId(req.params.tmdbId, 'TMDB id')));
  }));

  // Where to watch: Watchmode when its key is set, otherwise TMDB's list (from JustWatch)
  app.get('/api/tmdb/movie/:tmdbId/providers', authenticateToken, ah(async (req, res) => {
    const tmdbId = toId(req.params.tmdbId, 'TMDB id');
    const region = /^[A-Z]{2}$/.test(String(req.query.region || '')) ? req.query.region : config.watchmode.region;
    if (watchmodeService.isConfigured()) {
      try {
        return res.json(await watchmodeService.getStreaming(tmdbId, region));
      } catch (err) {
        console.error('Watchmode error:', err.response ? err.response.status : err.message);
      }
    }
    const tmdb = await tmdbService.getWatchProviders(tmdbId, region);
    res.json(tmdb ? { source: 'tmdb', region, ...tmdb } : null);
  }));

  // ==================== GROUPS ====================

  app.post('/api/groups', authenticateToken, ah(async (req, res) => {
    const name = String(req.body.name || '').trim();
    if (name.length < 2 || name.length > 50) throw new HttpError(400, 'Group name must be between 2 and 50 characters');
    const watchModel = WATCH_MODELS.includes(req.body.watchModel) ? req.body.watchModel : 'solo';
    const layout = ['poster', 'stubs'].includes(req.body.layout) ? req.body.layout : 'poster';

    const group = await db.transaction(async () => {
      let inviteCode;
      for (let i = 0; i < 5; i++) {
        inviteCode = generateInviteCode();
        if (!(await db.getAsync('SELECT 1 FROM groups WHERE invite_code = ?', [inviteCode]))) break;
      }
      const { lastID } = await db.runAsync(
        'INSERT INTO groups (name, created_by, invite_code, default_watch_model, club_layout) VALUES (?, ?, ?, ?, ?)',
        [name, req.user.id, inviteCode, watchModel, layout]
      );
      await db.runAsync('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)', [lastID, req.user.id]);
      return { id: lastID, name, invite_code: inviteCode, invite_url: inviteUrl(inviteCode), default_watch_model: watchModel, club_layout: layout };
    });

    res.status(201).json({ ...group, is_leader: 1, member_count: 1, message: 'Group created successfully' });
  }));

  app.get('/api/groups', authenticateToken, ah(async (req, res) => {
    const groups = await db.allAsync(
      `SELECT g.*,
              (g.created_by = @me) AS is_leader,
              (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) AS member_count,
              CASE WHEN g.created_by = @me
                   THEN (SELECT COUNT(*) FROM pending_members WHERE group_id = g.id AND status = 'pending')
                   ELSE 0 END AS pending_count,
              (SELECT id FROM movie_sessions WHERE group_id = g.id AND status != 'closed'
                ORDER BY created_at DESC, id DESC LIMIT 1) AS active_session_id
         FROM groups g
         JOIN group_members gm ON gm.group_id = g.id
        WHERE gm.user_id = @me
        ORDER BY g.created_at DESC`,
      { '@me': req.user.id }
    );
    res.json(groups.map(g => ({ ...g, invite_url: inviteUrl(g.invite_code) })));
  }));

  app.get('/api/groups/:groupId', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const { count } = await db.getAsync('SELECT COUNT(*) AS count FROM group_members WHERE group_id = ?', [req.group.id]);
    res.json({ ...req.group, invite_url: inviteUrl(req.group.invite_code), is_leader: req.isLeader ? 1 : 0, member_count: count });
  }));

  // The leader makes a new code; the old code and link stop working
  app.post('/api/groups/:groupId/invite-code', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    let code;
    for (let i = 0; i < 5; i++) {
      code = generateInviteCode();
      if (!(await db.getAsync('SELECT 1 FROM groups WHERE invite_code = ?', [code]))) break;
    }
    await db.runAsync('UPDATE groups SET invite_code = ? WHERE id = ?', [code, req.group.id]);
    res.json({ invite_code: code, invite_url: inviteUrl(code) });
  }));

  // What a code opens, shown before someone asks to join
  app.get('/api/invites/:inviteCode', authenticateToken, ah(async (req, res) => {
    const code = normalizeInviteCode(req.params.inviteCode);
    const club = code && await invitePreview(code);
    if (!club) throw new HttpError(404, 'This invite link does not work any more. The leader may have made a new one.');
    const [member, pending] = await Promise.all([
      db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [club.id, req.user.id]),
      db.getAsync("SELECT 1 FROM pending_members WHERE group_id = ? AND user_id = ? AND status = 'pending'", [club.id, req.user.id]),
    ]);
    res.json({
      group_id: club.id,
      name: club.name,
      leader: club.leader,
      member_count: club.member_count,
      watch_model: club.default_watch_model,
      movie_title: club.movie_title || null,
      poster_path: club.poster_path || null,
      invite_code: club.invite_code,
      is_member: Boolean(member),
      is_pending: Boolean(pending),
    });
  }));

  app.post('/api/groups/join/:inviteCode', authenticateToken, ah(async (req, res) => {
    const code = normalizeInviteCode(req.params.inviteCode);
    const group = await findGroupByInvite(code);
    if (!group) throw new HttpError(404, 'This invite link does not work any more. The leader may have made a new one.');

    if (await db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [group.id, req.user.id])) {
      throw new HttpError(400, 'Already a member of this group');
    }
    try {
      await db.runAsync('INSERT INTO pending_members (group_id, user_id, status) VALUES (?, ?, ?)', [group.id, req.user.id, 'pending']);
    } catch (err) {
      if (/UNIQUE/.test(err.message)) throw new HttpError(409, 'Your request is already waiting for approval');
      throw err;
    }
    await notify(() => notificationService.notifyPendingMember(group.id, req.user.username));
    res.json({ message: 'Join request sent. Waiting for approval.', groupName: group.name });
  }));

  app.get('/api/groups/:groupId/members', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const members = await db.allAsync(
      `SELECT u.id, u.username, u.email, gm.joined_at, (g.created_by = u.id) AS is_leader
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         JOIN groups g ON g.id = gm.group_id
        WHERE gm.group_id = ?
        ORDER BY is_leader DESC, gm.joined_at ASC`,
      [req.group.id]
    );
    // Only the leader sees members' email addresses
    res.json(members.map(m => (req.isLeader || m.id === req.user.id ? m : { ...m, email: undefined })));
  }));

  app.get('/api/groups/:groupId/pending', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const pending = await db.allAsync(
      `SELECT pm.id, pm.status, pm.created_at, u.id AS user_id, u.username, u.email
         FROM pending_members pm
         JOIN users u ON u.id = pm.user_id
        WHERE pm.group_id = ? AND pm.status = 'pending'
        ORDER BY pm.created_at ASC`,
      [req.group.id]
    );
    res.json(pending);
  }));

  async function loadPending(req) {
    const pendingId = toId(req.params.pendingId, 'request id');
    const pending = await db.getAsync(
      "SELECT * FROM pending_members WHERE id = ? AND group_id = ? AND status = 'pending'",
      [pendingId, req.group.id]
    );
    if (!pending) throw new HttpError(404, 'Pending request not found');
    return pending;
  }

  app.post('/api/groups/:groupId/pending/:pendingId/approve', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const pending = await loadPending(req);
    await db.transaction(async () => {
      await db.runAsync('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)', [req.group.id, pending.user_id]);
      await db.runAsync("UPDATE pending_members SET status = 'approved' WHERE id = ?", [pending.id]);
    });
    await notify(() => notificationService.notifyMemberApproved(pending.user_id, req.group.id, req.group.name));
    res.json({ message: 'Member approved successfully' });
  }));

  app.post('/api/groups/:groupId/pending/:pendingId/deny', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const pending = await loadPending(req);
    await db.runAsync("UPDATE pending_members SET status = 'denied' WHERE id = ?", [pending.id]);
    await notify(() => notificationService.notifyMemberDenied(pending.user_id, req.group.name));
    res.json({ message: 'Member denied' });
  }));

  app.post('/api/groups/:groupId/mute', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const muted = req.body.muted ? 1 : 0;
    await db.runAsync(
      `INSERT INTO group_mutes (user_id, group_id, muted) VALUES (?, ?, ?)
       ON CONFLICT(user_id, group_id) DO UPDATE SET muted = excluded.muted`,
      [req.user.id, req.group.id, muted]
    );
    res.json({ message: muted ? 'Group muted' : 'Group unmuted', muted });
  }));

  app.get('/api/groups/:groupId/mute', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const row = await db.getAsync('SELECT muted FROM group_mutes WHERE user_id = ? AND group_id = ?', [req.user.id, req.group.id]);
    res.json({ muted: row ? row.muted : 0 });
  }));

  // ==================== SESSIONS ====================

  const SESSION_SELECT = `
    SELECT ms.*, s.movie_title AS selected_movie_title, s.poster_path, s.tmdb_id,
           s.release_year, s.vote_average, s.overview, g.name AS group_name
      FROM movie_sessions ms
      JOIN groups g ON g.id = ms.group_id
      LEFT JOIN movie_suggestions s ON s.id = ms.selected_movie_id`;

  // Home screen: what each of my clubs is doing now, plus movies we finished lately
  app.get('/api/home', authenticateToken, ah(async (req, res) => {
    const me = req.user.id;
    const base = `${SESSION_SELECT}
      JOIN group_members gm ON gm.group_id = ms.group_id AND gm.user_id = ?`;
    const [active, recent] = await Promise.all([
      db.allAsync(
        `SELECT q.*,
                (SELECT COUNT(*) FROM group_members WHERE group_id = q.group_id) AS member_count,
                (SELECT COUNT(*) FROM user_watch_status WHERE session_id = q.id AND has_watched = 1) AS watched_count,
                (SELECT COUNT(*) FROM movie_suggestions WHERE session_id = q.id) AS suggestion_count,
                (SELECT has_watched FROM user_watch_status WHERE session_id = q.id AND user_id = ?) AS me_watched
           FROM (${base} WHERE ms.status != 'closed') q
          ORDER BY q.created_at DESC, q.id DESC`,
        [me, me]
      ),
      db.allAsync(
        `${base} WHERE ms.status = 'closed' AND ms.selected_movie_id IS NOT NULL
          ORDER BY ms.created_at DESC, ms.id DESC LIMIT 12`,
        [me]
      ),
    ]);
    const pick = r => ({
      session_id: r.id,
      group_id: r.group_id,
      group_name: r.group_name,
      status: r.status,
      watch_model: r.watch_model,
      deadline_date: r.deadline_date,
      scheduled_watch_time: r.scheduled_watch_time,
      movie_title: r.selected_movie_title || null,
      poster_path: r.selected_movie_title ? r.poster_path : null,
      release_year: r.selected_movie_title ? r.release_year : null,
    });
    res.json({
      active: active.map(r => ({
        ...pick(r),
        member_count: r.member_count,
        watched_count: r.watched_count,
        suggestion_count: r.suggestion_count,
        me_watched: Boolean(r.me_watched),
      })),
      recent: recent.map(r => ({ ...pick(r), created_at: r.created_at })),
    });
  }));

  async function sessionView(sessionId, userId, isLeader) {
    const session = await db.getAsync(`${SESSION_SELECT} WHERE ms.id = ?`, [sessionId]);
    const [{ count: memberCount }, { count: reviewCount }, mine, myReview, mySuggestion] = await Promise.all([
      db.getAsync('SELECT COUNT(*) AS count FROM group_members WHERE group_id = ?', [session.group_id]),
      db.getAsync('SELECT COUNT(*) AS count FROM video_reviews WHERE session_id = ?', [sessionId]),
      db.getAsync('SELECT has_watched, personal_watch_date FROM user_watch_status WHERE session_id = ? AND user_id = ?', [sessionId, userId]),
      db.getAsync('SELECT 1 FROM video_reviews WHERE session_id = ? AND user_id = ?', [sessionId, userId]),
      db.getAsync('SELECT id FROM movie_suggestions WHERE session_id = ? AND user_id = ?', [sessionId, userId]),
    ]);
    const vetoes = await db.allAsync(
      `SELECT v.user_id, u.username, s.movie_title FROM session_vetoes v
         JOIN users u ON u.id = v.user_id JOIN movie_suggestions s ON s.id = v.suggestion_id
        WHERE v.session_id = ? ORDER BY v.created_at, v.id`, [sessionId]);
    const { count: ratingCount } = await db.getAsync('SELECT COUNT(*) AS count FROM movie_ratings WHERE session_id = ?', [sessionId]);
    const usedVeto = vetoes.some(v => v.user_id === userId);
    let othersLeft = 0;
    if (['voting', 'watching'].includes(session.status) && reviewCount + ratingCount === 0 && !usedVeto) {
      const vetoed = new Set((await db.allAsync('SELECT suggestion_id FROM session_vetoes WHERE session_id = ?', [sessionId])).map(r => r.suggestion_id));
      const watched = await clubWatchedTmdbIds(session.group_id, sessionId);
      othersLeft = (await db.allAsync('SELECT id, tmdb_id FROM movie_suggestions WHERE session_id = ?', [sessionId]))
        .filter(x => x.id !== session.selected_movie_id && !vetoed.has(x.id) && !watched.has(x.tmdb_id)).length;
    }
    return {
      ...session,
      is_leader: isLeader ? 1 : 0,
      member_count: memberCount,
      review_count: reviewCount,
      can_respin: isLeader && ['voting', 'watching'].includes(session.status) && reviewCount + ratingCount === 0,
      can_veto: othersLeft > 0,
      vetoes: vetoes.map(v => ({ user_id: v.user_id, username: displayName(v.username), movie_title: v.movie_title })),
      me: {
        has_suggested: Boolean(mySuggestion),
        has_watched: Boolean(mine && mine.has_watched),
        personal_watch_date: mine ? mine.personal_watch_date : null,
        has_reviewed: Boolean(myReview),
        used_veto: usedVeto,
      },
    };
  }

  app.post('/api/sessions', authenticateToken, ah(async (req, res) => {
    const groupId = toId(req.body.groupId, 'group id');
    const { group, isLeader } = await loadMembership(groupId, req.user.id);

    const { count } = await db.getAsync('SELECT COUNT(*) AS count FROM group_members WHERE group_id = ?', [groupId]);
    if (count < 2) throw new HttpError(400, 'A group needs at least 2 members to start a movie night');

    const open = await db.getAsync("SELECT id FROM movie_sessions WHERE group_id = ? AND status != 'closed'", [groupId]);
    if (open) throw new HttpError(409, 'This group already has a movie night in progress');

    // Only the leader picks the watch mode; others get the group default
    let watchModel = group.default_watch_model || 'solo';
    let deadline = 7;
    if (isLeader) {
      if (req.body.watchModel !== undefined) {
        if (!WATCH_MODELS.includes(req.body.watchModel)) throw new HttpError(400, 'Watch mode must be solo or party');
        watchModel = req.body.watchModel;
      }
      if (req.body.deadlineDuration !== undefined) {
        deadline = Number(req.body.deadlineDuration);
        if (!DEADLINE_DAYS.includes(deadline)) throw new HttpError(400, 'Deadline must be 1, 2 or 3 weeks');
      }
    }

    const { lastID } = await db.runAsync(
      'INSERT INTO movie_sessions (group_id, watch_model, deadline_duration) VALUES (?, ?, ?)',
      [groupId, watchModel, deadline]
    );
    res.status(201).json({ id: lastID, watch_model: watchModel, deadline_duration: deadline, message: 'Session created successfully' });
  }));

  app.get('/api/groups/:groupId/active-session', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const session = await db.getAsync(
      `${SESSION_SELECT} WHERE ms.group_id = ? AND ms.status != 'closed' ORDER BY ms.created_at DESC, ms.id DESC LIMIT 1`,
      [req.group.id]
    );
    res.json(session || null);
  }));

  app.get('/api/groups/:groupId/sessions', authenticateToken, requireGroupMember, ah(async (req, res) => {
    res.json(await db.allAsync(`${SESSION_SELECT} WHERE ms.group_id = ? ORDER BY ms.created_at DESC, ms.id DESC LIMIT 50`, [req.group.id]));
  }));

  app.get('/api/sessions/:sessionId', authenticateToken, requireSessionMember, ah(async (req, res) => {
    res.json(await sessionView(req.movieSession.id, req.user.id, req.isLeader));
  }));

  // Leader sets Solo or Party Mode (and the Solo deadline) before the pick
  app.put('/api/sessions/:sessionId/watch-mode', authenticateToken, requireSessionMember, requireLeader,
    requireStatus('collecting_suggestions'), ah(async (req, res) => {
      const watchModel = req.body.watchModel;
      if (!WATCH_MODELS.includes(watchModel)) throw new HttpError(400, 'Watch mode must be solo or party');
      let deadline = req.movieSession.deadline_duration || 7;
      if (req.body.deadlineDuration !== undefined) {
        deadline = Number(req.body.deadlineDuration);
        if (!DEADLINE_DAYS.includes(deadline)) throw new HttpError(400, 'Deadline must be 1, 2 or 3 weeks');
      }
      await db.runAsync('UPDATE movie_sessions SET watch_model = ?, deadline_duration = ? WHERE id = ?', [watchModel, deadline, req.movieSession.id]);
      res.json(await sessionView(req.movieSession.id, req.user.id, req.isLeader));
    }));

  // ==================== SUGGESTIONS ====================

  app.post('/api/sessions/:sessionId/suggestions', authenticateToken, requireSessionMember,
    requireStatus('collecting_suggestions'), ah(async (req, res) => {
      const b = req.body;
      const movieTitle = String(b.movieTitle || '').trim().slice(0, 200);
      const tmdbId = Number(b.tmdbId);
      if (!movieTitle || !Number.isInteger(tmdbId) || tmdbId <= 0) {
        throw new HttpError(400, 'Movie title and TMDB ID are required');
      }
      const rawPoster = b.posterPath ?? b.poster_path ?? null;
      const posterPath = typeof rawPoster === 'string' && /^\/[A-Za-z0-9._-]+$/.test(rawPoster) ? rawPoster : null;
      const releaseYear = /^\d{4}$/.test(String(b.releaseYear ?? b.release_year ?? '')) ? String(b.releaseYear ?? b.release_year) : null;
      const vote = Number(b.voteAverage ?? b.vote_average);
      const voteAverage = Number.isFinite(vote) && vote >= 0 && vote <= 10 ? vote : null;
      const overview = b.overview ? String(b.overview).slice(0, 2000) : null;

      const sessionId = req.movieSession.id;
      if (await db.getAsync('SELECT 1 FROM movie_suggestions WHERE session_id = ? AND user_id = ?', [sessionId, req.user.id])) {
        throw new HttpError(400, 'You have already submitted a suggestion for this session');
      }
      const dupe = await db.getAsync(
        'SELECT u.username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.session_id = ? AND s.tmdb_id = ?',
        [sessionId, tmdbId]
      );
      if (dupe) throw new HttpError(409, `${displayName(dupe.username)} already suggested that movie`);
      if ((await clubWatchedTmdbIds(req.movieSession.group_id, sessionId)).has(tmdbId)) {
        throw new HttpError(409, 'Your club has already watched that one. Pick something new.');
      }

      try {
        const { lastID } = await db.runAsync(
          `INSERT INTO movie_suggestions
             (session_id, user_id, movie_title, tmdb_id, poster_path, release_year, vote_average, overview)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [sessionId, req.user.id, movieTitle, tmdbId, posterPath, releaseYear, voteAverage, overview]
        );
        res.status(201).json({ id: lastID, poster_path: posterPath, message: 'Suggestion submitted successfully' });
      } catch (err) {
        if (/UNIQUE/.test(err.message)) throw new HttpError(400, 'You have already submitted a suggestion for this session');
        throw err;
      }
    }));

  app.get('/api/sessions/:sessionId/suggestions', authenticateToken, requireSessionMember, ah(async (req, res) => {
    res.json(await db.allAsync(
      `SELECT s.*, u.username FROM movie_suggestions s JOIN users u ON u.id = s.user_id
        WHERE s.session_id = ? ORDER BY s.created_at ASC, s.id ASC`,
      [req.movieSession.id]
    ));
  }));

  // Picks one suggestion at random, once per session
  // Movies this club has already watched, by TMDB id, so the wheel never repeats one
  async function clubWatchedTmdbIds(groupId, exceptSessionId = 0) {
    const rows = await db.allAsync(
      `SELECT DISTINCT s.tmdb_id FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
        WHERE ms.group_id = ? AND ms.id != ? AND ms.status IN ('watching', 'closed') AND s.tmdb_id IS NOT NULL`,
      [groupId, exceptSessionId]);
    return new Set(rows.map(r => r.tmdb_id));
  }

  async function vetoedIds(sessionId) {
    return new Set((await db.allAsync('SELECT suggestion_id FROM session_vetoes WHERE session_id = ?', [sessionId])).map(r => r.suggestion_id));
  }

  // Pick again from the suggestions still in play, for a re-spin or a veto.
  // Watch dates and "watched" marks reset because they were for the old movie.
  async function repick(session) {
    const reviews = await db.getAsync(
      `SELECT (SELECT COUNT(*) FROM video_reviews WHERE session_id = @s) + (SELECT COUNT(*) FROM movie_ratings WHERE session_id = @s) AS count`,
      { '@s': session.id });
    if (reviews.count > 0) throw new HttpError(409, "Reviews are already in, so the movie can't be changed");
    const suggestions = await db.allAsync(
      'SELECT s.*, u.username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.session_id = ? ORDER BY s.id',
      [session.id]
    );
    const vetoed = await vetoedIds(session.id);
    const watched = await clubWatchedTmdbIds(session.group_id, session.id);
    const others = suggestions.filter(s => s.id !== session.selected_movie_id && !vetoed.has(s.id) && !watched.has(s.tmdb_id));
    if (others.length === 0) throw new HttpError(400, 'There are no other suggestions left on the wheel');

    const selected = others[crypto.randomInt(others.length)];
    const deadline = new Date(Date.now() + (session.deadline_duration || 7) * 86400000).toISOString();
    const nextStatus = session.watch_model === 'party' ? 'voting' : 'watching';
    const { changes } = await db.runAsync(
      `UPDATE movie_sessions
          SET selected_movie_id = ?, status = ?, deadline_date = ?, scheduled_watch_time = NULL, watch_date = NULL
        WHERE id = ? AND selected_movie_id = ? AND status IN ('voting', 'watching')`,
      [selected.id, nextStatus, deadline, session.id, session.selected_movie_id]
    );
    if (changes === 0) throw new HttpError(409, 'The movie night changed. Reload and try again.');
    await db.runAsync('DELETE FROM user_watch_status WHERE session_id = ?', [session.id]);
    await db.runAsync('DELETE FROM sent_reminders WHERE session_id = ?', [session.id]);
    await db.runAsync('DELETE FROM time_votes WHERE slot_id IN (SELECT id FROM time_vote_slots WHERE session_id = ?)', [session.id]);
    await db.runAsync('DELETE FROM time_vote_slots WHERE session_id = ?', [session.id]);
    return { selected, suggestions: suggestions.filter(s => !vetoed.has(s.id)), deadline, nextStatus };
  }

  async function afterRepick(session, picked, res, extra = {}) {
    const { selected, suggestions, deadline, nextStatus } = picked;
    await notify(() => notificationService.notifyMovieSelected(session.id, session.group_id, selected.movie_title));
    if (nextStatus === 'voting') {
      await notify(() => notificationService.notifyVotingOpened(session.id, session.group_id, selected.movie_title));
    }
    res.json({
      message: 'Movie selected successfully',
      selectedMovie: selected,
      selectedSuggestionId: selected.id,
      candidates: suggestions.map(s => ({ id: s.id, movie_title: s.movie_title, poster_path: s.poster_path })),
      status: nextStatus,
      deadline_date: deadline,
      tmdbId: selected.tmdb_id,
      ...extra,
    });
  }

  app.post('/api/sessions/:sessionId/select-movie', authenticateToken, requireSessionMember,
    requireStatus('collecting_suggestions'), ah(async (req, res) => {
      const session = req.movieSession;
      const picked = await db.transaction(async () => {
        const suggestions = await db.allAsync(
          'SELECT s.*, u.username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.session_id = ? ORDER BY s.id',
          [session.id]
        );
        if (suggestions.length < 2) throw new HttpError(400, 'Need at least 2 suggestions to select a movie');
        const watched = await clubWatchedTmdbIds(session.group_id, session.id);
        const pool = suggestions.filter(s => !watched.has(s.tmdb_id));
        if (pool.length === 0) throw new HttpError(400, 'The club has already watched every movie on the wheel');

        const selected = pool[crypto.randomInt(pool.length)];
        const deadline = new Date(Date.now() + (session.deadline_duration || 7) * 86400000).toISOString();
        const nextStatus = session.watch_model === 'party' ? 'voting' : 'watching';

        const { changes } = await db.runAsync(
          `UPDATE movie_sessions SET status = ?, selected_movie_id = ?, deadline_date = ?
            WHERE id = ? AND status = 'collecting_suggestions'`,
          [nextStatus, selected.id, deadline, session.id]
        );
        if (changes === 0) throw new HttpError(409, 'A movie has already been picked');
        return { selected, suggestions, deadline, nextStatus };
      });

      const { selected, suggestions, deadline, nextStatus } = picked;
      await notify(() => notificationService.notifyMovieSelected(session.id, session.group_id, selected.movie_title));
      if (nextStatus === 'voting') {
        await notify(() => notificationService.notifyVotingOpened(session.id, session.group_id, selected.movie_title));
      }

      res.json({
        message: 'Movie selected successfully',
        selectedMovie: selected,
        selectedSuggestionId: selected.id,
        candidates: suggestions.map(s => ({ id: s.id, movie_title: s.movie_title, poster_path: s.poster_path })),
        status: nextStatus,
        deadline_date: deadline,
        tmdbId: selected.tmdb_id,
      });
    }));

  // Leader only: pick again from the other suggestions, before any review is posted
  app.post('/api/sessions/:sessionId/respin', authenticateToken, requireSessionMember, requireLeader,
    requireStatus('voting', 'watching'), ah(async (req, res) => {
      const session = req.movieSession;
      const picked = await db.transaction(() => repick(session));
      await afterRepick(session, picked, res);
    }));

  // Any member, once per movie night: veto the pick and the wheel spins again without it
  app.post('/api/sessions/:sessionId/veto', authenticateToken, requireSessionMember,
    requireStatus('voting', 'watching'), ah(async (req, res) => {
      const session = req.movieSession;
      const picked = await db.transaction(async () => {
        if (await db.getAsync('SELECT 1 FROM session_vetoes WHERE session_id = ? AND user_id = ?', [session.id, req.user.id])) {
          throw new HttpError(409, 'You already used your veto for this movie night');
        }
        await db.runAsync('INSERT INTO session_vetoes (session_id, user_id, suggestion_id) VALUES (?, ?, ?)',
          [session.id, req.user.id, session.selected_movie_id]);
        return repick(session);
      });
      const vetoed = await db.getAsync('SELECT movie_title FROM movie_suggestions WHERE id = ?', [session.selected_movie_id]);
      await afterRepick(session, picked, res, { vetoed: vetoed ? vetoed.movie_title : null, vetoedBy: displayName(req.user.username) });
    }));

  // ==================== WATCH STATUS ====================

  // Everyone in the group, with their watch date, watched and review status
  app.get('/api/sessions/:sessionId/watch-status', authenticateToken, requireSessionMember, ah(async (req, res) => {
    res.json(await db.allAsync(
      `SELECT u.id AS user_id, u.username,
              COALESCE(ws.has_watched, 0) AS has_watched,
              ws.personal_watch_date, ws.marked_at,
              EXISTS (SELECT 1 FROM video_reviews vr WHERE vr.session_id = @s AND vr.user_id = u.id) AS has_reviewed
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         LEFT JOIN user_watch_status ws ON ws.session_id = @s AND ws.user_id = u.id
        WHERE gm.group_id = @g
        ORDER BY u.username COLLATE NOCASE`,
      { '@s': req.movieSession.id, '@g': req.movieSession.group_id }
    ));
  }));

  // ---------- Ratings and written reviews ----------
  const REVIEW_MAX = 2000;

  function cleanRating(body) {
    const stars = Number(body && body.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpError(400, 'Pick 1 to 5 stars');
    let review = body.review == null ? '' : String(body.review);
    review = review.replace(/\r\n?/g, '\n').trim();
    if (review.length > REVIEW_MAX) throw new HttpError(400, `Reviews can be up to ${REVIEW_MAX} characters`);
    return { stars, review: review || null };
  }

  // Rate the picked movie; rating it also counts as having watched it
  app.put('/api/sessions/:sessionId/rating', authenticateToken, requireSessionMember,
    requireStatus('watching', 'closed'), ah(async (req, res) => {
      const session = req.movieSession;
      if (!session.selected_movie_id) throw new HttpError(409, 'No movie has been picked yet');
      const { stars, review } = cleanRating(req.body);
      await db.runAsync(
        `INSERT INTO movie_ratings (session_id, user_id, stars, review) VALUES (?, ?, ?, ?)
         ON CONFLICT(session_id, user_id) DO UPDATE SET stars = excluded.stars, review = excluded.review,
           updated_at = datetime('now')`,
        [session.id, req.user.id, stars, review]
      );
      await db.runAsync(
        `INSERT INTO user_watch_status (session_id, user_id, has_watched, marked_at)
         VALUES (?, ?, 1, datetime('now'))
         ON CONFLICT(session_id, user_id) DO UPDATE SET has_watched = 1,
           marked_at = COALESCE(user_watch_status.marked_at, datetime('now'))`,
        [session.id, req.user.id]
      );
      const mine = await db.getAsync('SELECT stars, review, updated_at FROM movie_ratings WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]);
      res.json(mine);
    }));

  // Everyone's ratings for this movie night. Others' written reviews stay hidden
  // until you've watched it, so nobody reads spoilers first.
  app.get('/api/sessions/:sessionId/ratings', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const session = req.movieSession;
    const rows = await db.allAsync(
      `SELECT r.user_id, u.username, r.stars, r.review, r.updated_at
         FROM movie_ratings r JOIN users u ON u.id = r.user_id
        WHERE r.session_id = ? ORDER BY r.updated_at DESC`,
      [session.id]
    );
    const watched = await db.getAsync('SELECT has_watched FROM user_watch_status WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]);
    const canRead = Boolean(watched && watched.has_watched);
    const count = rows.length;
    const average = count ? Math.round((rows.reduce((t, r) => t + r.stars, 0) / count) * 10) / 10 : null;
    const mine = rows.find(r => r.user_id === req.user.id) || null;
    res.json({
      average,
      count,
      locked: !canRead,
      mine: mine && { stars: mine.stars, review: mine.review, updated_at: mine.updated_at },
      ratings: rows.map(r => ({
        user_id: r.user_id,
        username: displayName(r.username),
        stars: r.stars,
        review: canRead || r.user_id === req.user.id ? r.review : null,
        updated_at: r.updated_at,
      })),
    });
  }));

  // Every movie I've watched, in any club, with my rating and review
  const WATCHED_SELECT = `
    SELECT ms.id AS session_id, ms.group_id, g.name AS group_name,
           s.movie_title, s.poster_path, s.tmdb_id, s.release_year,
           pu.username AS picked_by,
           COALESCE(ws.marked_at, r.created_at, ms.created_at) AS watched_at,
           r.stars, r.review,
           EXISTS (SELECT 1 FROM video_reviews vr WHERE vr.session_id = ms.id AND vr.user_id = @me) AS has_video_review
      FROM movie_sessions ms
      JOIN groups g ON g.id = ms.group_id
      JOIN movie_suggestions s ON s.id = ms.selected_movie_id
      LEFT JOIN users pu ON pu.id = s.user_id
      LEFT JOIN user_watch_status ws ON ws.session_id = ms.id AND ws.user_id = @me
      LEFT JOIN movie_ratings r ON r.session_id = ms.id AND r.user_id = @me
     WHERE (ws.has_watched = 1 OR r.id IS NOT NULL)
       AND EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = ms.group_id AND gm.user_id = @me)`;

  function watchedRow(r) {
    return {
      ...r,
      picked_by: r.picked_by ? displayName(r.picked_by) : null,
      has_video_review: Boolean(r.has_video_review),
    };
  }

  app.get('/api/me/watched', authenticateToken, ah(async (req, res) => {
    const rows = await db.allAsync(`${WATCHED_SELECT} ORDER BY watched_at DESC, ms.id DESC`, { '@me': req.user.id });
    res.json(rows.map(watchedRow));
  }));

  // One club's year: movies, average rating, best picker, top-rated movie
  async function clubYear(groupId, y) {
    const avg = list => list.length ? Math.round((list.reduce((t, x) => t + x, 0) / list.length) * 10) / 10 : null;
    const nights = await db.allAsync(
      `SELECT ms.id, s.movie_title, s.poster_path, pu.username AS picker,
              (SELECT AVG(stars) FROM movie_ratings r WHERE r.session_id = ms.id) AS average
         FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
         LEFT JOIN users pu ON pu.id = s.user_id
        WHERE ms.group_id = ? AND ms.status IN ('watching', 'closed') AND strftime('%Y', ms.created_at) = ?`,
      [groupId, String(y)]);
    const rated = nights.filter(n => n.average != null);
    const byPicker = {};
    for (const n of rated) if (n.picker) (byPicker[n.picker] = byPicker[n.picker] || []).push(n.average);
    const best = Object.entries(byPicker)
      .map(([name, list]) => ({ username: displayName(name), average: avg(list), picks: list.length }))
      .sort((a, b) => b.average - a.average || b.picks - a.picks)[0] || null;
    const top = [...rated].sort((a, b) => b.average - a.average)[0];
    return {
      movies: nights.length,
      average: avg(rated.map(n => n.average)),
      best_picker: best,
      top_movie: top ? { title: top.movie_title, poster_path: top.poster_path, average: Math.round(top.average * 10) / 10 } : null,
    };
  }

  const CLUB_LAYOUTS = ['poster', 'stubs'];

  // The leader picks how the club page looks for everyone in the club
  app.put('/api/groups/:groupId/layout', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const layout = req.body && req.body.layout;
    if (!CLUB_LAYOUTS.includes(layout)) throw new HttpError(400, 'Layout must be poster or stubs');
    await db.runAsync('UPDATE groups SET club_layout = ? WHERE id = ?', [layout, req.group.id]);
    res.json({ layout });
  }));

  // Everything the club page shows, in one call
  app.get('/api/groups/:groupId/page', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const g = req.group;
    const me = req.user.id;
    const members = await db.allAsync(
      `SELECT u.id, u.username FROM group_members gm JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = ? ORDER BY (u.id = ?) DESC, gm.joined_at, u.id`, [g.id, g.created_by]);
    const leader = members.find(m => m.id === g.created_by);
    const active = await db.getAsync(
      `${SESSION_SELECT} WHERE ms.group_id = ? AND ms.status != 'closed' ORDER BY ms.created_at DESC, ms.id DESC LIMIT 1`, [g.id]);
    let activeOut = null;
    if (active) {
      const counts = await db.getAsync(
        `SELECT (SELECT COUNT(*) FROM user_watch_status WHERE session_id = @s AND has_watched = 1) AS watched,
                (SELECT COUNT(*) FROM movie_suggestions WHERE session_id = @s) AS suggestions,
                (SELECT COUNT(DISTINCT user_id) FROM time_votes v JOIN time_vote_slots t ON t.id = v.slot_id WHERE t.session_id = @s) AS voters`,
        { '@s': active.id });
      activeOut = {
        ...active,
        picked_by: active.selected_movie_id
          ? displayName((await db.getAsync('SELECT u.username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.id = ?', [active.selected_movie_id]) || {}).username || '')
          : null,
        watched_count: counts.watched,
        suggestion_count: counts.suggestions,
        voter_count: counts.voters,
        slots: active.status === 'voting' ? await slotsWithVotes(active.id, me) : [],
      };
    }
    const past = await db.allAsync(
      `SELECT ms.id AS session_id, ms.status, s.movie_title, s.poster_path, s.tmdb_id, pu.username AS picked_by,
              COALESCE(ms.scheduled_watch_time, ms.deadline_date, ms.created_at) AS watched_on,
              (SELECT AVG(stars) FROM movie_ratings r WHERE r.session_id = ms.id) AS average,
              (SELECT COUNT(*) FROM movie_ratings r WHERE r.session_id = ms.id) AS rating_count,
              (SELECT COALESCE(has_watched, 0) FROM user_watch_status w WHERE w.session_id = ms.id AND w.user_id = @me) AS me_watched,
              EXISTS (SELECT 1 FROM movie_ratings r WHERE r.session_id = ms.id AND r.user_id = @me) AS me_rated
         FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
         LEFT JOIN users pu ON pu.id = s.user_id
        WHERE ms.group_id = @g AND ms.id != @active
        ORDER BY ms.created_at DESC, ms.id DESC LIMIT 50`,
      { '@g': g.id, '@me': me, '@active': active ? active.id : 0 });
    const history = [];
    for (const p of past) {
      const canRead = Boolean(p.me_watched || p.me_rated);
      const review = canRead ? await db.getAsync(
        `SELECT u.username, r.stars, r.review FROM movie_ratings r JOIN users u ON u.id = r.user_id
          WHERE r.session_id = ? AND r.review IS NOT NULL AND r.review != '' ORDER BY r.stars DESC, r.updated_at DESC LIMIT 1`,
        [p.session_id]) : null;
      history.push({
        session_id: p.session_id,
        status: p.status,
        movie_title: p.movie_title,
        poster_path: p.poster_path,
        tmdb_id: p.tmdb_id,
        picked_by: p.picked_by ? displayName(p.picked_by) : null,
        watched_on: p.watched_on,
        average: p.average == null ? null : Math.round(p.average * 10) / 10,
        rating_count: p.rating_count,
        top_review: review ? { username: displayName(review.username), stars: review.stars, text: review.review } : null,
      });
    }
    const year = new Date().getUTCFullYear();
    res.json({
      group: {
        id: g.id,
        name: g.name,
        layout: CLUB_LAYOUTS.includes(g.club_layout) ? g.club_layout : 'poster',
        default_watch_model: g.default_watch_model || 'solo',
        created_at: g.created_at,
        is_leader: req.isLeader ? 1 : 0,
        invite_code: g.invite_code,
        invite_url: inviteUrl(g.invite_code),
        leader: leader ? displayName(leader.username) : null,
        member_count: members.length,
      },
      members: members.map(m => ({ id: m.id, username: displayName(m.username) })),
      active: activeOut,
      history,
      year: { year, ...(await clubYear(g.id, year)) },
    });
  }));

  // Year in Review: my year, and each of my clubs' year
  app.get('/api/me/year', authenticateToken, ah(async (req, res) => {
    const year = req.query.year ? Number(req.query.year) : new Date().getUTCFullYear();
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, 'Invalid year');
    const me = req.user.id;
    const y = String(year);
    const watched = (await db.allAsync(`${WATCHED_SELECT} AND strftime('%Y', COALESCE(ws.marked_at, r.created_at, ms.created_at)) = @y
      ORDER BY watched_at DESC`, { '@me': me, '@y': y })).map(watchedRow);
    const rated = watched.filter(w => w.stars);
    const avg = list => list.length ? Math.round((list.reduce((t, x) => t + x, 0) / list.length) * 10) / 10 : null;
    const { picks } = await db.getAsync(
      `SELECT COUNT(*) AS picks FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
        WHERE s.user_id = ? AND strftime('%Y', ms.created_at) = ?`, [me, y]);
    const groups = await db.allAsync(
      `SELECT g.id, g.name FROM groups g JOIN group_members gm ON gm.group_id = g.id WHERE gm.user_id = ? ORDER BY g.name COLLATE NOCASE`, [me]);
    const clubs = [];
    for (const g of groups) clubs.push({ group_id: g.id, name: g.name, ...(await clubYear(g.id, y)) });
    res.json({
      year,
      watched_count: watched.length,
      average_rating: avg(rated.map(w => w.stars)),
      picks,
      top_rated: [...rated].sort((a, b) => b.stars - a.stars || String(b.watched_at).localeCompare(String(a.watched_at))).slice(0, 3),
      clubs,
    });
  }));

  app.post('/api/sessions/:sessionId/mark-watched', authenticateToken, requireSessionMember,
    requireStatus('watching'), ah(async (req, res) => {
      const session = req.movieSession;
      // Upsert so a personal watch date set earlier is kept
      await db.runAsync(
        `INSERT INTO user_watch_status (session_id, user_id, has_watched, marked_at)
         VALUES (?, ?, 1, datetime('now'))
         ON CONFLICT(session_id, user_id) DO UPDATE SET has_watched = 1, marked_at = datetime('now')`,
        [session.id, req.user.id]
      );
      const movie = await db.getAsync('SELECT movie_title FROM movie_suggestions WHERE id = ?', [session.selected_movie_id]);
      await notify(() => notificationService.notifyUserWatched(
        session.id, session.group_id, req.user.id, req.user.username, movie ? movie.movie_title : 'the movie'
      ));
      res.json({ message: 'Marked as watched' });
    }));

  // Solo Mode: each member picks when they'll watch, before the deadline
  app.post('/api/sessions/:sessionId/watch-date', authenticateToken, requireSessionMember,
    requireStatus('watching'), ah(async (req, res) => {
      const session = req.movieSession;
      if (session.watch_model !== 'solo') throw new HttpError(409, 'Party Mode uses a group vote for the watch time');
      const date = parseFutureDate(req.body.watchDate, { allowPastHours: 24 });
      if (session.deadline_date && date > new Date(session.deadline_date)) {
        throw new HttpError(400, 'Pick a date before the deadline');
      }
      await db.runAsync(
        `INSERT INTO user_watch_status (session_id, user_id, personal_watch_date) VALUES (?, ?, ?)
         ON CONFLICT(session_id, user_id) DO UPDATE SET personal_watch_date = excluded.personal_watch_date`,
        [session.id, req.user.id, date.toISOString()]
      );
      res.json({ message: 'Watch date set successfully', personal_watch_date: date.toISOString() });
    }));

  // ==================== PARTY MODE VOTING ====================

  async function slotsWithVotes(sessionId, userId) {
    const slots = await db.allAsync(
      `SELECT ts.id, ts.session_id, ts.proposed_time, ts.created_at,
              (SELECT COUNT(*) FROM time_votes tv WHERE tv.slot_id = ts.id) AS vote_count,
              EXISTS (SELECT 1 FROM time_votes tv WHERE tv.slot_id = ts.id AND tv.user_id = ?) AS my_vote,
              (SELECT GROUP_CONCAT(u.username, ', ') FROM time_votes tv JOIN users u ON u.id = tv.user_id
                WHERE tv.slot_id = ts.id) AS voters
         FROM time_vote_slots ts
        WHERE ts.session_id = ?
        ORDER BY ts.proposed_time ASC`,
      [userId, sessionId]
    );
    return slots.map(s => ({ ...s, voters: s.voters ? s.voters.split(', ') : [] }));
  }

  // Any member can offer times; the leader locks in the winner
  app.post('/api/sessions/:sessionId/vote-slots', authenticateToken, requireSessionMember,
    requireStatus('voting'), ah(async (req, res) => {
      const { proposedTimes } = req.body;
      if (!Array.isArray(proposedTimes) || proposedTimes.length === 0 || proposedTimes.length > 12) {
        throw new HttpError(400, 'Add between 1 and 12 time slots');
      }
      const times = [...new Set(proposedTimes.map(t => parseFutureDate(t).toISOString()))];
      const existing = new Set((await db.allAsync('SELECT proposed_time FROM time_vote_slots WHERE session_id = ?', [req.movieSession.id])).map(r => r.proposed_time));
      for (const t of times.filter(t => !existing.has(t))) {
        await db.runAsync('INSERT INTO time_vote_slots (session_id, proposed_time) VALUES (?, ?)', [req.movieSession.id, t]);
      }
      res.json({ message: 'Time slots created', slots: await slotsWithVotes(req.movieSession.id, req.user.id) });
    }));

  app.get('/api/sessions/:sessionId/vote-slots', authenticateToken, requireSessionMember, ah(async (req, res) => {
    res.json(await slotsWithVotes(req.movieSession.id, req.user.id));
  }));

  // Replaces this member's votes; counts are always recomputed
  app.post('/api/sessions/:sessionId/vote', authenticateToken, requireSessionMember,
    requireStatus('voting'), ah(async (req, res) => {
      const { slotIds } = req.body;
      if (!Array.isArray(slotIds) || slotIds.length === 0) throw new HttpError(400, 'At least one time slot must be selected');
      const ids = [...new Set(slotIds.map(id => toId(id, 'slot id')))];
      const valid = await db.allAsync(
        `SELECT id FROM time_vote_slots WHERE session_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
        [req.movieSession.id, ...ids]
      );
      if (valid.length !== ids.length) throw new HttpError(400, 'One of those time slots is not part of this session');

      await db.transaction(async () => {
        await db.runAsync(
          'DELETE FROM time_votes WHERE user_id = ? AND slot_id IN (SELECT id FROM time_vote_slots WHERE session_id = ?)',
          [req.user.id, req.movieSession.id]
        );
        for (const id of ids) await db.runAsync('INSERT INTO time_votes (slot_id, user_id) VALUES (?, ?)', [id, req.user.id]);
        await db.runAsync(
          `UPDATE time_vote_slots SET vote_count = (SELECT COUNT(*) FROM time_votes WHERE slot_id = time_vote_slots.id)
            WHERE session_id = ?`,
          [req.movieSession.id]
        );
      });
      res.json({ message: 'Votes recorded', slots: await slotsWithVotes(req.movieSession.id, req.user.id) });
    }));

  app.post('/api/sessions/:sessionId/finalize-vote', authenticateToken, requireSessionMember, requireLeader,
    requireStatus('voting'), ah(async (req, res) => {
      const session = req.movieSession;
      const winner = await db.getAsync(
        `SELECT ts.*, (SELECT COUNT(*) FROM time_votes tv WHERE tv.slot_id = ts.id) AS votes
           FROM time_vote_slots ts WHERE ts.session_id = ?
          ORDER BY votes DESC, ts.proposed_time ASC LIMIT 1`,
        [session.id]
      );
      if (!winner || winner.votes === 0) throw new HttpError(400, 'No votes yet');

      await db.runAsync(
        "UPDATE movie_sessions SET scheduled_watch_time = ?, watch_date = ?, status = 'watching' WHERE id = ?",
        [winner.proposed_time, winner.proposed_time, session.id]
      );
      await notify(() => notificationService.notifyWatchTimeSelected(session.id, session.group_id, winner.proposed_time));
      res.json({ message: 'Watch time finalized', watchTime: winner.proposed_time, votes: winner.votes });
    }));

  // ==================== REVIEWS ====================

  app.post('/api/sessions/:sessionId/reviews', authenticateToken, requireSessionMember, upload.single('video'), ah(async (req, res) => {
    const session = req.movieSession;
    try {
      if (!req.file) throw new HttpError(400, 'Video file is required');
      if (session.status !== 'watching') throw new HttpError(409, 'Reviews open once the watch time is set');
      if (await db.getAsync('SELECT 1 FROM video_reviews WHERE session_id = ? AND user_id = ?', [session.id, req.user.id])) {
        throw new HttpError(409, 'You already submitted a review');
      }
      const duration = checkVideoLength(req.file, req.body.durationSeconds);
      const videoPath = `/uploads/videos/${req.file.filename}`;

      const reviewId = await db.transaction(async () => {
        const { lastID } = await db.runAsync(
          'INSERT INTO video_reviews (session_id, user_id, video_path, duration_seconds) VALUES (?, ?, ?, ?)',
          [session.id, req.user.id, videoPath, duration]
        );
        await db.runAsync(
          'INSERT INTO chat_messages (session_id, user_id, message_type, video_path, is_review) VALUES (?, ?, ?, ?, 1)',
          [session.id, req.user.id, 'video', videoPath]
        );
        await db.runAsync(
          `INSERT INTO user_watch_status (session_id, user_id, has_watched, marked_at)
           VALUES (?, ?, 1, datetime('now'))
           ON CONFLICT(session_id, user_id) DO UPDATE SET has_watched = 1,
             marked_at = COALESCE(user_watch_status.marked_at, datetime('now'))`,
          [session.id, req.user.id]
        );
        return lastID;
      });

      const movie = await db.getAsync('SELECT movie_title FROM movie_suggestions WHERE id = ?', [session.selected_movie_id]);
      await notify(() => notificationService.notifyReviewSubmitted(
        session.id, session.group_id, req.user.id, req.user.username, movie ? movie.movie_title : 'the movie'
      ));

      res.status(201).json({
        id: reviewId,
        videoPath,
        video_url: links.signMedia(videoPath, req.user.id),
        duration_seconds: duration,
        message: 'Review submitted successfully',
      });
    } catch (err) {
      removeUpload(req.file);
      if (/UNIQUE/.test(err.message || '')) throw new HttpError(409, 'You already submitted a review');
      throw err;
    }
  }));

  // Locked until this member submits their own review
  app.get('/api/sessions/:sessionId/reviews', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const sessionId = req.movieSession.id;
    const mine = await db.getAsync('SELECT * FROM video_reviews WHERE session_id = ? AND user_id = ?', [sessionId, req.user.id]);
    const { count } = await db.getAsync('SELECT COUNT(*) AS count FROM video_reviews WHERE session_id = ?', [sessionId]);
    if (!mine) return res.json({ locked: true, reviews: [], review_count: count });

    const reviews = await db.allAsync(
      `SELECT vr.*, u.username FROM video_reviews vr JOIN users u ON u.id = vr.user_id
        WHERE vr.session_id = ? ORDER BY vr.created_at ASC, vr.id ASC`,
      [sessionId]
    );
    res.json({ locked: false, reviews: reviews.map(r => withVideoUrl(r, req.user.id)), review_count: count });
  }));

  // ==================== CHAT ====================

  app.get('/api/sessions/:sessionId/chat', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const sessionId = req.movieSession.id;
    const mine = await db.getAsync('SELECT 1 FROM video_reviews WHERE session_id = ? AND user_id = ?', [sessionId, req.user.id]);
    if (!mine) return res.json({ locked: true, messages: [] });

    const after = Number(req.query.after) || 0;
    const messages = await db.allAsync(
      `SELECT cm.*, u.username FROM chat_messages cm JOIN users u ON u.id = cm.user_id
        WHERE cm.session_id = ? AND cm.id > ?
        ORDER BY cm.created_at ASC, cm.id ASC LIMIT 500`,
      [sessionId, after]
    );
    res.json({ locked: false, messages: messages.map(m => withVideoUrl(m, req.user.id)) });
  }));

  app.post('/api/sessions/:sessionId/chat', authenticateToken, requireSessionMember, upload.single('video'), ah(async (req, res) => {
    const session = req.movieSession;
    try {
      const mine = await db.getAsync('SELECT 1 FROM video_reviews WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]);
      if (!mine) throw new HttpError(403, 'Submit your review to unlock the chat');
      if (session.status === 'closed') throw new HttpError(409, 'This movie night is closed');

      const content = req.body.content ? String(req.body.content).trim().slice(0, 2000) : '';
      let videoPath = null;
      if (req.file) {
        checkVideoLength(req.file, req.body.durationSeconds);
        videoPath = `/uploads/videos/${req.file.filename}`;
      } else if (!content) {
        throw new HttpError(400, 'Message cannot be empty');
      }
      const msgType = videoPath ? 'video' : 'text';
      const { lastID } = await db.runAsync(
        'INSERT INTO chat_messages (session_id, user_id, message_type, content, video_path) VALUES (?, ?, ?, ?, ?)',
        [session.id, req.user.id, msgType, content || null, videoPath]
      );
      await notify(() => notificationService.notifyChatMessage(session.id, session.group_id, req.user.id, req.user.username, msgType));

      const message = await db.getAsync(
        'SELECT cm.*, u.username FROM chat_messages cm JOIN users u ON u.id = cm.user_id WHERE cm.id = ?',
        [lastID]
      );
      res.status(201).json({ id: lastID, message: 'Message posted successfully', data: withVideoUrl(message, req.user.id) });
    } catch (err) {
      removeUpload(req.file);
      throw err;
    }
  }));

  // ==================== NOTIFICATIONS ====================

  app.get('/api/notifications', authenticateToken, ah(async (req, res) => {
    res.json(await db.allAsync('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50', [req.user.id]));
  }));

  app.get('/api/notifications/unread-count', authenticateToken, ah(async (req, res) => {
    const { count } = await db.getAsync('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id]);
    res.json({ count });
  }));

  app.post('/api/notifications/read-all', authenticateToken, ah(async (req, res) => {
    await db.runAsync('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    res.json({ message: 'All notifications marked as read' });
  }));

  app.post('/api/notifications/:notificationId/read', authenticateToken, ah(async (req, res) => {
    const id = toId(req.params.notificationId, 'notification id');
    await db.runAsync('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id, req.user.id]);
    res.json({ message: 'Notification marked as read' });
  }));

  // Every type, enabled unless the member turned it off
  app.get('/api/notification-preferences', authenticateToken, ah(async (req, res) => {
    const rows = await db.allAsync('SELECT notification_type, enabled FROM notification_preferences WHERE user_id = ?', [req.user.id]);
    const saved = Object.fromEntries(rows.map(r => [r.notification_type, r.enabled]));
    res.json(NOTIFICATION_TYPES.map(type => ({ notification_type: type, enabled: saved[type] === undefined ? 1 : saved[type] })));
  }));

  app.post('/api/notification-preferences', authenticateToken, ah(async (req, res) => {
    const { notificationType, enabled } = req.body;
    if (!NOTIFICATION_TYPES.includes(notificationType)) throw new HttpError(400, 'Unknown notification type');
    await db.runAsync(
      `INSERT INTO notification_preferences (user_id, notification_type, enabled) VALUES (?, ?, ?)
       ON CONFLICT(user_id, notification_type) DO UPDATE SET enabled = excluded.enabled`,
      [req.user.id, notificationType, enabled ? 1 : 0]
    );
    res.json({ message: 'Preference updated' });
  }));

  // ==================== LEADER ACTIONS ====================

  app.post('/api/sessions/:sessionId/extend-deadline', authenticateToken, requireSessionMember, requireLeader,
    requireStatus('voting', 'watching'), ah(async (req, res) => {
      const session = req.movieSession;
      const days = Number(req.body.days);
      if (!Number.isInteger(days) || days < 1 || days > 21) throw new HttpError(400, 'Extend by 1 to 21 days');

      const base = Math.max(session.deadline_date ? new Date(session.deadline_date).getTime() : 0, Date.now());
      const newDeadline = new Date(base + days * 86400000).toISOString();
      await db.runAsync('UPDATE movie_sessions SET deadline_date = ?, deadline_duration = deadline_duration + ? WHERE id = ?', [newDeadline, days, session.id]);
      // Let the 24-hour warning fire again for the new deadline
      await db.runAsync("DELETE FROM sent_reminders WHERE session_id = ? AND kind IN ('deadline_24h', 'missing_review')", [session.id]);
      await notify(() => notificationService.notifyDeadlineExtended(session.id, session.group_id, newDeadline));
      res.json({ message: 'Deadline extended', newDeadline });
    }));

  app.post('/api/sessions/:sessionId/close', authenticateToken, requireSessionMember, requireLeader,
    requireStatus(...OPEN_STATUSES), ah(async (req, res) => {
      const session = req.movieSession;
      await db.runAsync("UPDATE movie_sessions SET status = 'closed' WHERE id = ?", [session.id]);
      const movie = await db.getAsync('SELECT movie_title FROM movie_suggestions WHERE id = ?', [session.selected_movie_id]);
      await notify(() => notificationService.notifySessionClosed(session.id, session.group_id, movie ? movie.movie_title : 'the movie'));
      res.json({ message: 'Session closed' });
    }));

  // ==================== CALENDAR ====================

  async function eventFor(req) {
    if (!req.movieSession.selected_movie_id) throw new HttpError(409, 'No movie has been picked yet');
    try {
      return await calendarService.prepareEventData(req.movieSession, req.user.id);
    } catch (err) {
      if (/No watch date/.test(err.message)) throw new HttpError(409, 'Set a watch date first');
      throw err;
    }
  }

  app.get('/api/sessions/:sessionId/calendar.ics', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const eventData = await eventFor(req);
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="movie-night-${req.movieSession.id}.ics"`);
    res.send(calendarService.generateICS(eventData));
  }));

  app.get('/api/sessions/:sessionId/calendar/google-url', authenticateToken, requireSessionMember, ah(async (req, res) => {
    res.json({ url: calendarService.generateGoogleCalendarUrl(await eventFor(req)) });
  }));

  // Signed links a calendar app or browser can open without logging in
  app.get('/api/sessions/:sessionId/calendar/apple-url', authenticateToken, requireSessionMember, ah(async (req, res) => {
    await eventFor(req); // fail early if there's nothing to add yet
    res.json({
      url: calendarService.generateAppleCalendarUrl(req.movieSession.id, req.user.id),
      icsUrl: calendarService.generateIcsDownloadUrl(req.movieSession.id, req.user.id),
    });
  }));

  // ==================== ERRORS ====================

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Video is too large (150 MB max)' : 'Upload failed';
      return res.status(status).json({ error: message });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    if (err.status === 502 || err.status === 503) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}

module.exports = { createApp, HttpError, normalizeInviteCode };
