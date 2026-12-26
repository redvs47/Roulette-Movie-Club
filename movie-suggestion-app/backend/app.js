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
const { displayName, nameSql, cleanRealName } = require('./services/names');
const watchmodeService = require('./services/watchmodeService');
const tmdbService = require('./services/tmdbService');
const captionService = require('./services/captionService');
const notificationService = require('./services/notificationService');
const calendarService = require('./services/calendarService');
const links = require('./services/linkTokens');
const { getVideoDuration } = require('./services/videoDuration');
const { voiceToM4a } = require('./services/voiceFormat');
const { videoKind, stripVideoLocation } = require('./services/videoPrivacy');
const { logError } = require('./services/safeLog');
const legalPages = require('./services/legalPages');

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

// Movie-style avatars a member can pick instead of a photo
const AVATAR_PRESETS = ['popcorn', 'clapper', 'reel', 'ticket', 'camera', 'glasses', 'star', 'chair'];

// { kind: 'photo', url } or { kind: 'preset', id }, or null for initials
function avatarOf(row) {
  if (!row) return null;
  if (row.avatar_kind === 'photo' && /^avatar-[a-f0-9]{24}\.(jpg|png|webp)$/.test(row.avatar_value || '')) {
    return { kind: 'photo', url: `/media/avatars/${row.avatar_value}` };
  }
  if (row.avatar_kind === 'preset' && AVATAR_PRESETS.includes(row.avatar_value)) return { kind: 'preset', id: row.avatar_value };
  return null;
}

// A stored list of TMDB genre ids
function genreList(text) {
  return String(text || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
}

// What a picture file really is, from its first bytes (never trust the name or type)
function imageKind(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

function withAvatar(row) {
  if (!row) return row;
  const { avatar_kind, avatar_value, ...rest } = row;
  return { ...rest, avatar: avatarOf({ avatar_kind, avatar_value }) };
}

// Removes hidden details from a photo, like where it was taken (EXIF GPS), the
// camera and comments. Keeps the picture itself. Works on the raw file bytes.
function stripImageMetadata(buf, kind) {
  try {
    if (kind === 'jpg') {
      const parts = [buf.slice(0, 2)];
      let i = 2;
      while (i + 4 <= buf.length && buf[i] === 0xff) {
        const marker = buf[i + 1];
        if (marker === 0xda) { parts.push(buf.slice(i)); return Buffer.concat(parts); } // image data follows
        const len = buf.readUInt16BE(i + 2);
        const seg = buf.slice(i, i + 2 + len);
        // APP1 (EXIF, XMP), APP2-APP15 except ICC color (APP2 "ICC_PROFILE"), and comments go
        const isIcc = marker === 0xe2 && seg.slice(4, 15).toString('latin1') === 'ICC_PROFILE';
        const drop = (marker >= 0xe1 && marker <= 0xef && !isIcc) || marker === 0xfe;
        if (!drop) parts.push(seg);
        i += 2 + len;
      }
      return buf;
    }
    if (kind === 'png') {
      const out = [buf.slice(0, 8)];
      let i = 8;
      while (i + 12 <= buf.length) {
        const len = buf.readUInt32BE(i);
        const type = buf.slice(i + 4, i + 8).toString('latin1');
        const chunk = buf.slice(i, i + 12 + len);
        if (!['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'].includes(type)) out.push(chunk);
        i += 12 + len;
        if (type === 'IEND') break;
      }
      return Buffer.concat(out);
    }
    if (kind === 'webp') {
      const chunks = [];
      let i = 12;
      while (i + 8 <= buf.length) {
        const type = buf.slice(i, i + 4).toString('latin1');
        const len = buf.readUInt32LE(i + 4);
        const total = 8 + len + (len % 2);
        if (!['EXIF', 'XMP '].includes(type)) {
          let chunk = buf.slice(i, i + total);
          if (type === 'VP8X') { chunk = Buffer.from(chunk); chunk[8] &= ~0x0c; } // clear the EXIF and XMP flags
          chunks.push(chunk);
        }
        i += total;
      }
      const body = Buffer.concat(chunks);
      const head = Buffer.alloc(12);
      head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length + 4, 4); head.write('WEBP', 8, 'latin1');
      return Buffer.concat([head, body]);
    }
  } catch {
    return null;
  }
  return buf;
}

// The name other members see for this person: their username, or their own name if they chose it
async function publicName(userId) {
  const row = await db.getAsync(`SELECT ${nameSql('u')} AS name FROM users u WHERE u.id = ?`, [userId]);
  return row ? row.name : 'Someone';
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
    `SELECT g.id, g.name, g.invite_code, g.default_watch_model, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS leader,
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
  return jwt.sign({ id: user.id, username: user.username, email: user.email, tv: user.token_version || 0 }, config.jwtSecret, {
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

const MEDIA_TYPES_MESSAGE = 'Only MP4, MOV, WebM or MKV videos, or M4A, WebM or Ogg voice recordings, are allowed';
const isAudioFile = file => /^audio\//.test(file.mimetype) || /^\.(m4a|ogg|oga|opus)$/.test(path.extname(file.originalname).toLowerCase());

// Reads the uploaded video's length; falls back to the length the app reports
// for files that don't record it (browser WebM recordings)
function checkVideoLength(file, reportedSeconds) {
  // The file's own first bytes must say it is a video, whatever its name claims
  if (!videoKind(file.path)) throw new HttpError(400, MEDIA_TYPES_MESSAGE);
  // Phones record where a video was filmed; nobody in the club needs that
  stripVideoLocation(file.path);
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
  // A guest with a pass to this one movie night gets in, but not as a club member
  const guest = await db.getAsync('SELECT 1 FROM session_guests WHERE session_id = ? AND user_id = ?', [sessionId, req.user.id]);
  if (guest && !(await db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [session.group_id, req.user.id]))) {
    req.movieSession = session;
    req.group = await db.getAsync('SELECT * FROM groups WHERE id = ?', [session.group_id]);
    req.isLeader = false;
    req.isGuest = true;
    return next();
  }
  const { group, isLeader } = await loadMembership(session.group_id, req.user.id);
  req.movieSession = session;
  req.group = group;
  req.isLeader = isLeader;
  next();
});

// Club members only: guests can watch, rate, review and chat, but not shape the wheel
function requireClubMember(req, res, next) {
  if (req.isGuest) return next(new HttpError(403, 'Guests can watch and join the discussion, but only club members can do that'));
  next();
}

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
  const avatarDir = path.join(uploadDir, 'avatars');
  fs.mkdirSync(avatarDir, { recursive: true });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.AUTH_RATE_LIMIT) || 10,
    message: { error: 'Too many attempts, please try again after 15 minutes' },
    standardHeaders: true,
    legacyHeaders: false,
  });

  const reportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Thanks for all the reports. Please try again in a little while.' } });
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
  // HTTPS only. Behind Nginx Proxy Manager the proxy holds the certificate and says
  // which way the visitor came in; plain http visitors are sent to https, and browsers
  // are told to use https from then on. The container's own health check is let through.
  if (config.forceHttps) {
    app.use((req, res, next) => {
      if (req.secure) {
        res.set('Strict-Transport-Security', 'max-age=31536000');
        return next();
      }
      if (req.path === '/api/health') return next();
      if (req.method === 'GET' || req.method === 'HEAD') return res.redirect(308, `https://${req.get('host')}${req.originalUrl}`);
      return res.status(403).json({ error: 'Use https' });
    });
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

  // In Docker the website is built into the image and served from this same address
  const webDir = config.webDir && fs.existsSync(path.join(config.webDir, 'index.html')) ? config.webDir : null;
  if (webDir) {
    app.use(express.static(webDir, { index: 'index.html', maxAge: '1h', setHeaders: (res, file) => {
      if (/index\.html$/.test(file)) res.set('Cache-Control', 'no-cache');
    } }));
  }

  // Shared invite links land here. Message apps read the preview tags; people are sent
  // on to the web app's join screen, which asks them to sign in and shows the club.
  app.get('/join/:inviteCode', ah(async (req, res, next) => {
    if (req.query.app && webDir) return next();
    const code = normalizeInviteCode(req.params.inviteCode);
    const club = code && await invitePreview(code);
    // ?app=1 lets this same server hand the link to the website when both share one address
    const target = `${config.appUrl.replace(/\/+$/, '')}/join/${code}?app=1`;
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
      const okExt = /^\.(mp4|mov|m4v|webm|mkv|m4a|ogg|oga|opus)$/.test(path.extname(file.originalname).toLowerCase());
      const okType = /^(video|audio)\//.test(file.mimetype) || file.mimetype === 'application/octet-stream';
      if (okExt && okType) return cb(null, true);
      cb(new HttpError(400, MEDIA_TYPES_MESSAGE));
    },
  });

  const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });

  // ---------- health ----------
  // Privacy Policy and Terms, for the apps and the App Store listing
  for (const kind of ['privacy', 'terms']) {
    app.get(`/${kind}`, (req, res) => {
      const lang = req.query.lang === 'es' || req.query.lang === 'en' ? req.query.lang
        : /^es\b/i.test(String(req.get('Accept-Language') || '')) ? 'es' : 'en';
      res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      res.type('html').send(legalPages.page(kind, lang, process.env.SUPPORT_EMAIL || ''));
    });
  }

  app.get('/', (req, res) => res.json({ message: 'Reel Society API', version: '2.0.0' }));
  // The apps send their language; TMDB answers in Latin American Spanish where it has it
  const tmdbLanguage = req => (/^es\b/i.test(String(req.get('Accept-Language') || '')) ? 'es-MX' : 'en-US');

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

  // Profile pictures have long random names, and are only ever served as pictures
  app.get('/media/avatars/:file', (req, res) => {
    const m = /^avatar-[a-f0-9]{24}\.(jpg|png|webp)$/.exec(req.params.file);
    if (!m) return res.status(404).json({ error: 'Picture not found' });
    const full = path.join(avatarDir, req.params.file);
    if (!fs.existsSync(full)) return res.status(404).json({ error: 'Picture not found' });
    res.set('Content-Type', { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[m[1]]);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "default-src 'none'");
    res.set('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(full).pipe(res);
  });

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
    res.status(201).json({ message: 'User registered successfully', token: signLogin(user), user: await accountView(user.id), is_new: true });
  }));

  app.post('/api/auth/login', authLimiter, ah(async (req, res) => {
    const username = String(req.body.username || '').trim();
    const { password } = req.body;
    if (!username || !password) throw new HttpError(400, 'Username and password are required');

    const user = await db.getAsync('SELECT * FROM users WHERE (username = ? OR email = ?) AND deleted_at IS NULL', [username, username.toLowerCase()]);
    const ok = user && (await bcrypt.compare(String(password), user.password_hash));
    if (!ok) throw new HttpError(401, 'Invalid username or password');

    const safeUser = { id: user.id, username: user.username, email: user.email, token_version: user.token_version };
    res.json({ message: 'Login successful', token: signLogin(safeUser), user: await accountView(user.id) });
  }));

  // A member's all-time favorite movie and director, asked right after sign-up
  const allTimeOf = u => ({
    movie: u.fav_movie_tmdb_id
      ? { tmdb_id: u.fav_movie_tmdb_id, title: u.fav_movie_title, poster_path: u.fav_movie_poster, release_year: u.fav_movie_year }
      : null,
    director: u.fav_director_id ? { id: u.fav_director_id, name: u.fav_director_name } : null,
    favorite_genres: genreList(u.fav_genres),
    avoid_genres: genreList(u.avoid_genres),
  });

  const accountView = async id => {
    const user = await db.getAsync(`SELECT *, ${nameSql('users')} AS name FROM users WHERE id = ?`, [id]);
    if (!user) throw new HttpError(401, 'Account not found');
    return {
      id: user.id, username: user.username, email: user.email, name: user.name,
      real_name: user.real_name || '', show_real_name: !!user.show_real_name,
      all_time: allTimeOf(user),
      avatar: avatarOf(user),
      profile_visibility: user.profile_visibility === 'link' ? 'link' : 'club',
      is_admin: adminIds().includes(user.id),
    };
  };

  app.get('/api/auth/me', authenticateToken, ah(async (req, res) => {
    res.json(await accountView(req.user.id));
  }));

  // Whether other members see your username (the default) or your own name
  app.put('/api/me/name', authenticateToken, ah(async (req, res) => {
    const realName = cleanRealName(req.body.realName);
    if (realName === null) throw new HttpError(400, 'Your name can be up to 40 letters, without special symbols');
    const show = req.body.showRealName === true;
    if (show && !realName) throw new HttpError(400, 'Enter your name first, or keep showing your username');
    await db.runAsync('UPDATE users SET real_name = ?, show_real_name = ? WHERE id = ?', [realName || null, show ? 1 : 0, req.user.id]);
    res.json(await accountView(req.user.id));
  }));

  // ==================== TMDB ====================

  app.get('/api/tmdb/search', authenticateToken, ah(async (req, res) => {
    const query = String(req.query.query || '').trim().slice(0, 100);
    if (query.length < 2) return res.json([]);
    res.json(await tmdbService.searchMovies(query, tmdbLanguage(req)));
  }));

  app.get('/api/tmdb/movie/:tmdbId', authenticateToken, ah(async (req, res) => {
    res.json(await tmdbService.getMovieDetails(toId(req.params.tmdbId, 'TMDB id'), tmdbLanguage(req)));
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
    // Only the club leader adds people, so only the leader gets the invite link
    res.json(groups.map(g => (g.is_leader ? { ...g, invite_url: inviteUrl(g.invite_code) } : { ...g, invite_code: null, invite_url: null })));
  }));

  app.get('/api/groups/:groupId', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const { count } = await db.getAsync('SELECT COUNT(*) AS count FROM group_members WHERE group_id = ?', [req.group.id]);
    const invite = req.isLeader ? { invite_url: inviteUrl(req.group.invite_code) } : { invite_code: null, invite_url: null };
    res.json({ ...req.group, ...invite, is_leader: req.isLeader ? 1 : 0, member_count: count });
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
    await notify(async () => notificationService.notifyPendingMember(group.id, await publicName(req.user.id)));
    res.json({ message: 'Join request sent. Waiting for approval.', groupName: group.name });
  }));

  app.get('/api/groups/:groupId/members', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const members = await db.allAsync(
      `SELECT u.id, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, u.avatar_kind, u.avatar_value, u.email, gm.joined_at, (g.created_by = u.id) AS is_leader
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         JOIN groups g ON g.id = gm.group_id
        WHERE gm.group_id = ?
        ORDER BY is_leader DESC, gm.joined_at ASC`,
      [req.group.id]
    );
    // Only the leader sees members' email addresses
    res.json(members.map(({ avatar_kind, avatar_value, ...m }) => ({
      ...(req.isLeader || m.id === req.user.id ? m : { ...m, email: undefined }),
      avatar: avatarOf({ avatar_kind, avatar_value }),
    })));
  }));

  app.get('/api/groups/:groupId/pending', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const pending = await db.allAsync(
      `SELECT pm.id, pm.status, pm.created_at, u.id AS user_id, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, u.email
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
    // My clubs' nights, plus nights I'm a guest at
    const base = `${SESSION_SELECT}
      WHERE (ms.group_id IN (SELECT group_id FROM group_members WHERE user_id = @me)
          OR ms.id IN (SELECT session_id FROM session_guests WHERE user_id = @me))`;
    const [active, recent] = await Promise.all([
      db.allAsync(
        `SELECT q.*, EXISTS (SELECT 1 FROM session_guests sg WHERE sg.session_id = q.id AND sg.user_id = @me)
                       AND NOT EXISTS (SELECT 1 FROM group_members gm2 WHERE gm2.group_id = q.group_id AND gm2.user_id = @me) AS is_guest,
                (SELECT COUNT(*) FROM group_members WHERE group_id = q.group_id) AS member_count,
                (SELECT COUNT(*) FROM user_watch_status WHERE session_id = q.id AND has_watched = 1) AS watched_count,
                (SELECT COUNT(*) FROM movie_suggestions WHERE session_id = q.id) AS suggestion_count,
                (SELECT has_watched FROM user_watch_status WHERE session_id = q.id AND user_id = @me) AS me_watched
           FROM (${base} AND ms.status != 'closed') q
          ORDER BY q.created_at DESC, q.id DESC`,
        { '@me': me }
      ),
      db.allAsync(
        `${base} AND ms.status = 'closed' AND ms.selected_movie_id IS NOT NULL
          ORDER BY ms.created_at DESC, ms.id DESC LIMIT 12`,
        { '@me': me }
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
        is_guest: Boolean(r.is_guest),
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
      `SELECT v.user_id, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, s.movie_title FROM session_vetoes v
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
    const groupRow = await db.getAsync('SELECT theme_kind, theme_value, theme_label, theme_until, club_layout FROM groups WHERE id = ?', [session.group_id]);
    const [pickedGenres, meRow] = await Promise.all([
      session.selected_movie_id ? db.getAsync('SELECT genre_ids FROM movie_suggestions WHERE id = ?', [session.selected_movie_id]) : null,
      db.getAsync('SELECT avoid_genres FROM users WHERE id = ?', [userId]),
    ]);
    const avoid = new Set(genreList(meRow && meRow.avoid_genres));
    const avoidHits = genreList(pickedGenres && pickedGenres.genre_ids).filter(id => avoid.has(id))
      .map(id => (GENRES.find(g => g[0] === id) || [])[1]).filter(Boolean);
    const picker = session.selected_movie_id
      ? await db.getAsync('SELECT (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.id = ?', [session.selected_movie_id])
      : null;
    return {
      ...session,
      theme: themeOf(groupRow),
      club_layout: groupRow && groupRow.club_layout === 'stubs' ? 'stubs' : 'poster',
      picked_by: picker ? picker.username : null,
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
        // Genres this member said they'd rather skip; the club's pick still stands
        avoid_genres_hit: avoidHits,
        is_guest: !(await db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [session.group_id, userId])),
      },
      is_rewatch: Boolean(session.is_rewatch),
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

    // Once a year the leader can make it a Rewatch Night: a past favorite comes back
    let rewatch = false;
    if (req.body.rewatch === true) {
      if (!isLeader) throw new HttpError(403, 'Only the leader can start a Rewatch Night');
      const used = await rewatchUsedThisYear(groupId);
      if (used) throw new HttpError(409, 'Your club already had its Rewatch Night this year');
      if ((await clubWatchedTmdbIds(groupId)).size === 0) throw new HttpError(409, 'Watch a movie together first, then you can bring one back');
      rewatch = true;
    }

    const { lastID } = await db.runAsync(
      'INSERT INTO movie_sessions (group_id, watch_model, deadline_duration, is_rewatch) VALUES (?, ?, ?, ?)',
      [groupId, watchModel, deadline, rewatch ? 1 : 0]
    );
    res.status(201).json({ id: lastID, watch_model: watchModel, deadline_duration: deadline, is_rewatch: rewatch, message: 'Session created successfully' });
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

  app.post('/api/sessions/:sessionId/suggestions', authenticateToken, requireSessionMember, requireClubMember,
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
        'SELECT (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.session_id = ? AND s.tmdb_id = ?',
        [sessionId, tmdbId]
      );
      if (dupe) throw new HttpError(409, `${displayName(dupe.username)} already suggested that movie`);
      const rewatch = Boolean(req.movieSession.is_rewatch);
      if (rewatch) {
        if (!(await clubWatchedTmdbIds(req.movieSession.group_id, sessionId, { forRewatch: true })).has(tmdbId)) {
          throw new HttpError(409, "It's a Rewatch Night, so pick a movie your club has already watched");
        }
      } else if ((await clubWatchedTmdbIds(req.movieSession.group_id, sessionId)).has(tmdbId)) {
        throw new HttpError(409, 'Your club has already watched that one. Pick something new.');
      }
      // Genres and director feed the theme check and the profile stats
      let details = null;
      if (tmdbService.isConfigured()) details = await tmdbService.getMovieDetails(tmdbId).catch(() => null);
      const theme = themeOf(req.group);
      if (theme && !rewatch && fitsTheme(theme, details) === false) {
        throw new HttpError(409, `This month's theme is ${theme.label}. Pick a movie that fits it.`);
      }
      const genreIds = details && details.genres ? details.genres.map(g => g.id).join(',') : (Array.isArray(b.genreIds) ? b.genreIds.filter(Number.isInteger).join(',') : null);
      const director = details && details.crew ? details.crew.find(c => c.job === 'Director') : null;

      try {
        const { lastID } = await db.runAsync(
          `INSERT INTO movie_suggestions
             (session_id, user_id, movie_title, tmdb_id, poster_path, release_year, vote_average, overview, genre_ids, director_id, director_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [sessionId, req.user.id, movieTitle, tmdbId, posterPath, releaseYear, voteAverage, overview,
            genreIds || null, director ? director.id : null, director ? director.name : null]
        );
        res.status(201).json({ id: lastID, poster_path: posterPath, message: 'Suggestion submitted successfully' });
      } catch (err) {
        if (/UNIQUE/.test(err.message)) throw new HttpError(400, 'You have already submitted a suggestion for this session');
        throw err;
      }
    }));

  app.get('/api/sessions/:sessionId/suggestions', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const rows = await db.allAsync(
      `SELECT s.*, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username FROM movie_suggestions s JOIN users u ON u.id = s.user_id
        WHERE s.session_id = ? ORDER BY s.created_at ASC, s.id ASC`,
      [req.movieSession.id]
    );
    // "Seen it" is only about me, from my own imported history; it never blocks a movie
    const seen = await seenKeys(req.user.id);
    res.json(rows.map(r => ({ ...r, me_seen: seen.has(`${titleKey(r.movie_title)}|${r.release_year || ''}`) || seen.has(`${titleKey(r.movie_title)}|`) })));
  }));

  // Picks one suggestion at random, once per session
  // Movies this club has already watched, by TMDB id, so the wheel never repeats one
  async function clubWatchedTmdbIds(groupId, exceptSessionId = 0, { forRewatch = false } = {}) {
    // A Rewatch Night is the one exception to no repeats
    if (exceptSessionId && !forRewatch) {
      const s2 = await db.getAsync('SELECT is_rewatch FROM movie_sessions WHERE id = ?', [exceptSessionId]);
      if (s2 && s2.is_rewatch) return new Set();
    }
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
      'SELECT s.*, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.session_id = ? ORDER BY s.id',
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

  app.post('/api/sessions/:sessionId/select-movie', authenticateToken, requireSessionMember, requireClubMember,
    requireStatus('collecting_suggestions'), ah(async (req, res) => {
      const session = req.movieSession;
      const picked = await db.transaction(async () => {
        const suggestions = await db.allAsync(
          'SELECT s.*, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.session_id = ? ORDER BY s.id',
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
          `UPDATE movie_sessions SET status = ?, selected_movie_id = ?, deadline_date = ?, theme_label = ?
            WHERE id = ? AND status = 'collecting_suggestions'`,
          [nextStatus, selected.id, deadline, (themeOf(req.group) || {}).label || null, session.id]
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
  app.post('/api/sessions/:sessionId/veto', authenticateToken, requireSessionMember, requireClubMember,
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
      await afterRepick(session, picked, res, { vetoed: vetoed ? vetoed.movie_title : null, vetoedBy: await publicName(req.user.id) });
    }));

  // ==================== WATCH STATUS ====================

  // Everyone in the group, with their watch date, watched and review status
  app.get('/api/sessions/:sessionId/watch-status', authenticateToken, requireSessionMember, ah(async (req, res) => {
    res.json(await db.allAsync(
      `SELECT u.id AS user_id, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username,
              COALESCE(ws.has_watched, 0) AS has_watched,
              ws.personal_watch_date, ws.marked_at,
              EXISTS (SELECT 1 FROM video_reviews vr WHERE vr.session_id = @s AND vr.user_id = u.id) AS has_reviewed
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         LEFT JOIN user_watch_status ws ON ws.session_id = @s AND ws.user_id = u.id
        WHERE gm.group_id = @g
        ORDER BY (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) COLLATE NOCASE`,
      { '@s': req.movieSession.id, '@g': req.movieSession.group_id }
    ));
  }));

  // ---------- Themed months ----------
  const GENRES = [
    [28, 'Action'], [12, 'Adventure'], [16, 'Animation'], [35, 'Comedy'], [80, 'Crime'], [99, 'Documentary'],
    [18, 'Drama'], [10751, 'Family'], [14, 'Fantasy'], [36, 'History'], [27, 'Horror'], [10402, 'Music'],
    [9648, 'Mystery'], [10749, 'Romance'], [878, 'Science Fiction'], [53, 'Thriller'], [10752, 'War'], [37, 'Western'],
  ];

  // Genres the club's members love, counted across everyone, most-loved first
  function clubGenres(members) {
    const counts = new Map();
    for (const m of members) for (const id of genreList(m.fav_genres)) counts.set(id, (counts.get(id) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([id, count]) => ({ id, name: (GENRES.find(g => g[0] === id) || [])[1], count })).filter(g => g.name);
  }
  const GENRE_NAMES = Object.fromEntries(GENRES);

  function themeOf(group, now = new Date()) {
    if (!group || !group.theme_kind || !group.theme_until) return null;
    if (new Date(group.theme_until) <= now) return null;
    return { kind: group.theme_kind, value: group.theme_value, label: group.theme_label, until: group.theme_until };
  }

  // Does a movie (TMDB details) fit the theme? null when it can't be told
  function fitsTheme(theme, details) {
    if (!theme || !details) return null;
    if (theme.kind === 'genre') return (details.genres || []).some(g => String(g.id) === String(theme.value));
    if (theme.kind === 'decade') {
      const y = Number(String(details.release_date || '').slice(0, 4));
      const d = Number(theme.value);
      return Boolean(y) && y >= d && y <= d + 9;
    }
    if (theme.kind === 'director') return (details.crew || []).some(c => c.job === 'Director' && String(c.id) === String(theme.value));
    return null;
  }

  app.get('/api/tmdb/genres', authenticateToken, (req, res) => {
    res.json(GENRES.map(([id, name]) => ({ id, name })));
  });

  app.get('/api/tmdb/directors', authenticateToken, ah(async (req, res) => {
    const query = String(req.query.query || '').trim().slice(0, 100);
    if (query.length < 2) return res.json([]);
    res.json(await tmdbService.searchDirectors(query));
  }));

  app.get('/api/tmdb/movie/:tmdbId/trailer', authenticateToken, ah(async (req, res) => {
    const title = String(req.query.title || '').trim().slice(0, 200);
    res.json(await tmdbService.getTrailer(toId(req.params.tmdbId, 'TMDB id'), title));
  }));

  // The leader sets a theme for a while (by default, to the end of this month), or clears it
  app.put('/api/groups/:groupId/theme', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const b = req.body || {};
    if (!b.kind) {
      await db.runAsync('UPDATE groups SET theme_kind = NULL, theme_value = NULL, theme_label = NULL, theme_until = NULL WHERE id = ?', [req.group.id]);
      return res.json({ theme: null });
    }
    let value; let label;
    if (b.kind === 'genre') {
      value = Number(b.value);
      if (!GENRE_NAMES[value]) throw new HttpError(400, 'Pick one of the listed genres');
      label = GENRE_NAMES[value];
    } else if (b.kind === 'decade') {
      value = Number(b.value);
      if (!Number.isInteger(value) || value % 10 !== 0 || value < 1920 || value > 2020) throw new HttpError(400, 'Pick a decade from the 1920s to the 2020s');
      label = `The ${value}s`;
    } else if (b.kind === 'director') {
      value = toId(b.value, 'director');
      label = String(b.label || '').trim().slice(0, 80);
      if (!label) throw new HttpError(400, "Add the director's name");
    } else {
      throw new HttpError(400, 'A theme is a genre, a decade or a director');
    }
    const now = new Date();
    let until = b.until ? new Date(b.until) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    if (Number.isNaN(until.getTime()) || until <= now || until - now > 366 * 86400000) {
      throw new HttpError(400, 'The theme needs an end date within the next year');
    }
    await db.runAsync('UPDATE groups SET theme_kind = ?, theme_value = ?, theme_label = ?, theme_until = ? WHERE id = ?',
      [b.kind, String(value), label, until.toISOString(), req.group.id]);
    res.json({ theme: { kind: b.kind, value: String(value), label, until: until.toISOString() } });
  }));

  // Movies that fit the club's theme, leaving out ones the club has watched
  app.get('/api/groups/:groupId/theme/suggestions', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const theme = themeOf(req.group);
    if (!theme) return res.json({ theme: null, movies: [] });
    if (!tmdbService.isConfigured()) return res.json({ theme, movies: [], note: 'Add a TMDB key to see suggestions' });
    const watched = await clubWatchedTmdbIds(req.group.id);
    const movies = await tmdbService.discover({
      genreId: theme.kind === 'genre' ? Number(theme.value) : null,
      decade: theme.kind === 'decade' ? Number(theme.value) : null,
      directorId: theme.kind === 'director' ? Number(theme.value) : null,
    }, watched, tmdbLanguage(req));
    res.json({ theme, movies });
  }));

  async function rewatchUsedThisYear(groupId) {
    const y = String(new Date().getUTCFullYear());
    return Boolean(await db.getAsync(
      "SELECT 1 FROM movie_sessions WHERE group_id = ? AND is_rewatch = 1 AND strftime('%Y', created_at) = ?", [groupId, y]));
  }

  // ---------- Guest Pass: one movie night, no club membership ----------
  const GUEST_LIMIT = 3;
  // Any club member can bring a guest to one movie night; only the leader adds people to the club
  app.post('/api/sessions/:sessionId/guest-pass', authenticateToken, requireSessionMember, requireClubMember, ah(async (req, res) => {
    const session = req.movieSession;
    if (session.status === 'closed') throw new HttpError(409, 'This movie night is closed');
    const { count } = await db.getAsync(
      `SELECT (SELECT COUNT(*) FROM session_guests WHERE session_id = @s)
            + (SELECT COUNT(*) FROM guest_passes WHERE session_id = @s AND used_by IS NULL AND expires_at > @now) AS count`,
      { '@s': session.id, '@now': new Date().toISOString() });
    if (count >= GUEST_LIMIT) throw new HttpError(409, `A movie night can have up to ${GUEST_LIMIT} guests`);
    const code = crypto.randomBytes(16).toString('base64url');
    const expires = new Date(Date.now() + 14 * 86400000).toISOString();
    await db.runAsync('INSERT INTO guest_passes (session_id, code, created_by, expires_at) VALUES (?, ?, ?, ?)', [session.id, code, req.user.id, expires]);
    res.status(201).json({ code, url: `${config.appUrl.replace(/\/$/, '')}/guest/${code}`, expires_at: expires });
  }));

  async function usablePass(code) {
    if (!/^[A-Za-z0-9_-]{20,30}$/.test(code)) throw new HttpError(404, 'This guest pass is not valid');
    const pass = await db.getAsync(
      `SELECT gp.*, ms.status, ms.group_id, g.name AS group_name, s.movie_title, s.poster_path,
              ${nameSql('u')} AS invited_by_name
         FROM guest_passes gp JOIN movie_sessions ms ON ms.id = gp.session_id JOIN groups g ON g.id = ms.group_id
         LEFT JOIN movie_suggestions s ON s.id = ms.selected_movie_id LEFT JOIN users u ON u.id = gp.created_by
        WHERE gp.code = ?`, [code]);
    if (!pass) throw new HttpError(404, 'This guest pass is not valid');
    return pass;
  }

  app.get('/api/guest/:code', authenticateToken, ah(async (req, res) => {
    const pass = await usablePass(String(req.params.code));
    const member = await db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [pass.group_id, req.user.id]);
    const already = await db.getAsync('SELECT 1 FROM session_guests WHERE session_id = ? AND user_id = ?', [pass.session_id, req.user.id]);
    const ok = !pass.used_by && pass.expires_at > new Date().toISOString() && pass.status !== 'closed';
    res.json({
      session_id: pass.session_id,
      club: pass.group_name,
      movie_title: pass.movie_title || null,
      poster_path: pass.poster_path || null,
      invited_by: pass.invited_by_name,
      status: member || already ? 'joined' : ok ? 'open' : 'expired',
    });
  }));

  app.post('/api/guest/:code', authenticateToken, ah(async (req, res) => {
    const pass = await usablePass(String(req.params.code));
    if (await db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [pass.group_id, req.user.id])) {
      return res.json({ session_id: pass.session_id, member: true });
    }
    if (await db.getAsync('SELECT 1 FROM session_guests WHERE session_id = ? AND user_id = ?', [pass.session_id, req.user.id])) {
      return res.json({ session_id: pass.session_id });
    }
    if (pass.used_by || pass.expires_at <= new Date().toISOString() || pass.status === 'closed') {
      throw new HttpError(410, 'This guest pass has been used or has expired. Ask for a new one.');
    }
    await db.transaction(async () => {
      const { changes } = await db.runAsync('UPDATE guest_passes SET used_by = ? WHERE id = ? AND used_by IS NULL', [req.user.id, pass.id]);
      if (!changes) throw new HttpError(410, 'This guest pass has just been used. Ask for a new one.');
      await db.runAsync('INSERT INTO session_guests (session_id, user_id, invited_by) VALUES (?, ?, ?)', [pass.session_id, req.user.id, pass.created_by]);
    });
    res.status(201).json({ session_id: pass.session_id });
  }));

  app.get('/api/sessions/:sessionId/guests', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const rows = await db.allAsync(
      `SELECT u.id AS user_id, ${nameSql('u')} AS username, u.avatar_kind, u.avatar_value
         FROM session_guests sg JOIN users u ON u.id = sg.user_id WHERE sg.session_id = ? ORDER BY sg.created_at`, [req.movieSession.id]);
    res.json(rows.map(withAvatar));
  }));

  app.delete('/api/sessions/:sessionId/guests/:userId', authenticateToken, requireSessionMember, requireLeader, ah(async (req, res) => {
    await db.runAsync('DELETE FROM session_guests WHERE session_id = ? AND user_id = ?', [req.movieSession.id, toId(req.params.userId, 'user id')]);
    res.json({ ok: true });
  }));

  // My movie nights as a guest, for the home screen
  app.get('/api/me/guest-nights', authenticateToken, ah(async (req, res) => {
    res.json(await db.allAsync(`${SESSION_SELECT} JOIN session_guests sg ON sg.session_id = ms.id AND sg.user_id = ?
      WHERE ms.status != 'closed' ORDER BY ms.created_at DESC LIMIT 10`, [req.user.id]));
  }));

  // ---------- Predict the Score ----------
  async function clubAverage(sessionId) {
    const row = await db.getAsync('SELECT AVG(stars) AS avg, COUNT(*) AS n FROM movie_ratings WHERE session_id = ?', [sessionId]);
    return { average: row.n ? Math.round(row.avg * 10) / 10 : null, count: row.n };
  }

  app.put('/api/sessions/:sessionId/prediction', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const session = req.movieSession;
    if (!session.selected_movie_id || !['voting', 'watching'].includes(session.status)) {
      throw new HttpError(409, 'Predictions open once the wheel picks a movie');
    }
    const guess = Number(req.body && req.body.guess);
    if (!Number.isFinite(guess) || guess < 1 || guess > 5 || Math.round(guess * 2) !== guess * 2) {
      throw new HttpError(400, 'Guess between 1 and 5 stars, in half stars');
    }
    const [watched, rated] = await Promise.all([
      db.getAsync('SELECT has_watched FROM user_watch_status WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]),
      db.getAsync('SELECT 1 FROM movie_ratings WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]),
    ]);
    if ((watched && watched.has_watched) || rated) throw new HttpError(409, 'Predictions close once you watch it');
    await db.runAsync(
      `INSERT INTO score_predictions (session_id, user_id, guess) VALUES (?, ?, ?)
       ON CONFLICT(session_id, user_id) DO UPDATE SET guess = excluded.guess, created_at = CURRENT_TIMESTAMP`,
      [session.id, req.user.id, guess]);
    res.json({ guess });
  }));

  app.get('/api/sessions/:sessionId/predictions', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const session = req.movieSession;
    const rows = await db.allAsync(
      `SELECT p.user_id, p.guess, ${nameSql('u')} AS username FROM score_predictions p JOIN users u ON u.id = p.user_id
        WHERE p.session_id = ?`, [session.id]);
    const { average, count } = await clubAverage(session.id);
    const { members } = await db.getAsync('SELECT COUNT(*) AS members FROM group_members WHERE group_id = ?', [session.group_id]);
    // Results show once the night is closed or every member has rated
    const revealed = average != null && (session.status === 'closed' || count >= members);
    const mine = rows.find(r => r.user_id === req.user.id);
    let results = [];
    if (revealed) {
      results = rows.map(r => ({ user_id: r.user_id, username: r.username, guess: r.guess, off_by: Math.round(Math.abs(r.guess - average) * 10) / 10 }))
        .sort((a, b) => a.off_by - b.off_by);
      const best = results.length ? results[0].off_by : null;
      results = results.map(r => ({ ...r, winner: r.off_by === best }));
    }
    const [watched, rated] = await Promise.all([
      db.getAsync('SELECT has_watched FROM user_watch_status WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]),
      db.getAsync('SELECT 1 FROM movie_ratings WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]),
    ]);
    res.json({
      mine: mine ? mine.guess : null,
      can_guess: Boolean(session.selected_movie_id) && ['voting', 'watching'].includes(session.status) && !(watched && watched.has_watched) && !rated,
      guesses: rows.length,
      revealed,
      average: revealed ? average : null,
      results,
    });
  }));

  // ---------- Hot Take: one quick poll per movie night, next to the discussion ----------
  const HOT_TAKE_PRESETS = [
    ['Better than the book?', 'Yes', 'No'],
    ['Would you watch it again?', 'Yes', 'No'],
    ['Did the ending work?', 'Yes', 'No'],
    ['Overrated or underrated?', 'Overrated', 'Underrated'],
    ['Better than the trailer made it look?', 'Better', 'Worse'],
  ];

  async function discussionOpen(sessionId, userId) {
    return Boolean(await db.getAsync('SELECT 1 FROM video_reviews WHERE session_id = ? AND user_id = ?', [sessionId, userId]));
  }

  app.get('/api/sessions/:sessionId/hot-take', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const sessionId = req.movieSession.id;
    if (!(await discussionOpen(sessionId, req.user.id))) return res.json({ locked: true, presets: [] });
    const take = await db.getAsync('SELECT question, option_a, option_b FROM hot_takes WHERE session_id = ?', [sessionId]);
    if (!take) return res.json({ locked: false, take: null, presets: HOT_TAKE_PRESETS.map(([question, a, b]) => ({ question, option_a: a, option_b: b })) });
    const votes = await db.allAsync('SELECT user_id, choice FROM hot_take_votes WHERE session_id = ?', [sessionId]);
    const mine = votes.find(v => v.user_id === req.user.id);
    res.json({
      locked: false,
      take,
      mine: mine ? mine.choice : null,
      // Counts show once you've voted, so nobody just follows the crowd
      results: mine ? { a: votes.filter(v => v.choice === 'a').length, b: votes.filter(v => v.choice === 'b').length } : null,
      votes: votes.length,
    });
  }));

  app.put('/api/sessions/:sessionId/hot-take', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const sessionId = req.movieSession.id;
    if (!(await discussionOpen(sessionId, req.user.id))) throw new HttpError(403, 'Send in your video or voice review to join the discussion');
    if (await db.getAsync('SELECT 1 FROM hot_takes WHERE session_id = ?', [sessionId])) throw new HttpError(409, 'This movie night already has its hot take');
    const clean = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
    const question = clean(req.body.question, 120);
    const a = clean(req.body.optionA, 30) || 'Yes';
    const b = clean(req.body.optionB, 30) || 'No';
    if (question.length < 3) throw new HttpError(400, 'Ask a question');
    if (a.toLowerCase() === b.toLowerCase()) throw new HttpError(400, 'Give two different answers');
    await db.runAsync('INSERT INTO hot_takes (session_id, question, option_a, option_b, created_by) VALUES (?, ?, ?, ?, ?)', [sessionId, question, a, b, req.user.id]);
    res.status(201).json({ question, option_a: a, option_b: b });
  }));

  app.post('/api/sessions/:sessionId/hot-take/vote', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const sessionId = req.movieSession.id;
    if (!(await discussionOpen(sessionId, req.user.id))) throw new HttpError(403, 'Send in your video or voice review to join the discussion');
    if (!(await db.getAsync('SELECT 1 FROM hot_takes WHERE session_id = ?', [sessionId]))) throw new HttpError(404, 'No hot take yet');
    const choice = req.body && req.body.choice;
    if (!['a', 'b'].includes(choice)) throw new HttpError(400, 'Pick one of the two answers');
    await db.runAsync(
      `INSERT INTO hot_take_votes (session_id, user_id, choice) VALUES (?, ?, ?)
       ON CONFLICT(session_id, user_id) DO UPDATE SET choice = excluded.choice`, [sessionId, req.user.id, choice]);
    res.json({ choice });
  }));

  // ---------- Press Play Together: a synced 3-2-1 for Party Mode ----------
  const PLAY_LEAD_MS = 10000;
  app.post('/api/sessions/:sessionId/play-together', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const session = req.movieSession;
    if (session.watch_model !== 'party' || session.status !== 'watching') {
      throw new HttpError(409, 'Press Play Together is for Party Mode nights once the time is set');
    }
    const current = session.play_at ? new Date(session.play_at) : null;
    if (current && current.getTime() > Date.now() - 60000) {
      return res.json({ play_at: current.toISOString(), server_now: new Date().toISOString() });
    }
    const at = new Date(Date.now() + PLAY_LEAD_MS).toISOString();
    await db.runAsync('UPDATE movie_sessions SET play_at = ?, play_by = ? WHERE id = ?', [at, req.user.id, session.id]);
    const others = (await db.allAsync(
      `SELECT user_id FROM group_members WHERE group_id = ? UNION SELECT user_id FROM session_guests WHERE session_id = ?`,
      [session.group_id, session.id])).map(r => r.user_id).filter(id => id !== req.user.id);
    const who = await publicName(req.user.id);
    await notify(() => notificationService.createNotification(others, 'play_together', 'Press play together',
      `${who} started the countdown. Open the movie night to press play at the same time.`, session.id, session.group_id));
    res.status(201).json({ play_at: at, server_now: new Date().toISOString() });
  }));

  app.get('/api/sessions/:sessionId/play-together', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const s2 = req.movieSession;
    const at = s2.play_at && new Date(s2.play_at).getTime() > Date.now() - 60000 ? s2.play_at : null;
    res.json({ play_at: at, started_by: at ? await publicName(s2.play_by) : null, server_now: new Date().toISOString() });
  }));

  // ---------- Leaving a club, leadership, removing members ----------
  app.post('/api/groups/:groupId/leave', authenticateToken, requireGroupMember, ah(async (req, res) => {
    const g = req.group;
    const { count } = await db.getAsync('SELECT COUNT(*) AS count FROM group_members WHERE group_id = ?', [g.id]);
    if (req.isLeader && count > 1) {
      throw new HttpError(409, 'Hand leadership to another member first, then you can leave');
    }
    if (count <= 1) {
      // The last member leaving ends the club
      await deleteClub(g.id);
      return res.json({ left: true, club_deleted: true });
    }
    await db.transaction(async () => {
      await db.runAsync('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', [g.id, req.user.id]);
      await db.runAsync('DELETE FROM pending_members WHERE group_id = ? AND user_id = ?', [g.id, req.user.id]);
    });
    res.json({ left: true, club_deleted: false });
  }));

  app.put('/api/groups/:groupId/leader', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const userId = toId(req.body && req.body.userId, 'member');
    if (userId === req.user.id) throw new HttpError(400, "You're already the leader");
    if (!(await db.getAsync('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [req.group.id, userId]))) {
      throw new HttpError(400, 'Pick someone who is in the club');
    }
    await db.runAsync('UPDATE groups SET created_by = ? WHERE id = ?', [userId, req.group.id]);
    const who = await publicName(userId);
    await notify(() => notificationService.createNotification([userId], 'leader', 'You lead the club now',
      `You're now the leader of ${req.group.name}.`, null, req.group.id));
    res.json({ leader: who });
  }));

  app.delete('/api/groups/:groupId/members/:userId', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    const userId = toId(req.params.userId, 'member');
    if (userId === req.user.id) throw new HttpError(400, 'To leave, hand leadership to someone else first');
    await db.runAsync('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', [req.group.id, userId]);
    res.json({ removed: true });
  }));

  app.delete('/api/groups/:groupId', authenticateToken, requireGroupMember, requireLeader, ah(async (req, res) => {
    await deleteClub(req.group.id);
    res.json({ deleted: true });
  }));

  async function deleteClub(groupId) {
    const videos = await db.allAsync(
      `SELECT vr.video_path AS p FROM video_reviews vr JOIN movie_sessions ms ON ms.id = vr.session_id WHERE ms.group_id = ?
       UNION SELECT cm.video_path FROM chat_messages cm JOIN movie_sessions ms ON ms.id = cm.session_id WHERE ms.group_id = ? AND cm.video_path IS NOT NULL`,
      [groupId, groupId]);
    await db.runAsync('DELETE FROM groups WHERE id = ?', [groupId]);
    for (const v of videos) if (v.p) fs.unlink(path.join(uploadDir, path.basename(v.p)), () => {});
  }

  // ---------- Removing posts: the author, or the club leader ----------
  app.delete('/api/sessions/:sessionId/chat/:messageId', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const msg = await db.getAsync('SELECT * FROM chat_messages WHERE id = ? AND session_id = ?', [toId(req.params.messageId, 'message'), req.movieSession.id]);
    if (!msg) throw new HttpError(404, 'Message not found');
    if (msg.user_id !== req.user.id && !req.isLeader) throw new HttpError(403, 'Only the author or the club leader can remove this');
    await db.runAsync('DELETE FROM chat_messages WHERE id = ?', [msg.id]);
    if (msg.video_path && !msg.is_review) fs.unlink(path.join(uploadDir, path.basename(msg.video_path)), () => {});
    res.json({ removed: true });
  }));

  app.delete('/api/sessions/:sessionId/reviews/:reviewId', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const review = await db.getAsync('SELECT * FROM video_reviews WHERE id = ? AND session_id = ?', [toId(req.params.reviewId, 'review'), req.movieSession.id]);
    if (!review) throw new HttpError(404, 'Review not found');
    if (review.user_id !== req.user.id && !req.isLeader) throw new HttpError(403, 'Only the author or the club leader can remove this');
    await db.transaction(async () => {
      await db.runAsync('DELETE FROM video_reviews WHERE id = ?', [review.id]);
      await db.runAsync('DELETE FROM chat_messages WHERE session_id = ? AND user_id = ? AND is_review = 1', [review.session_id, review.user_id]);
    });
    fs.unlink(path.join(uploadDir, path.basename(review.video_path)), () => {});
    res.json({ removed: true });
  }));

  // Captions on your own video review: fix what the automatic captions got wrong, or write them
  app.put('/api/sessions/:sessionId/reviews/:reviewId/captions', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const review = await db.getAsync('SELECT * FROM video_reviews WHERE id = ? AND session_id = ?', [toId(req.params.reviewId, 'review'), req.movieSession.id]);
    if (!review) throw new HttpError(404, 'Review not found');
    if (review.user_id !== req.user.id) throw new HttpError(403, 'Only the person in the video can change its captions');
    const vtt = captionService.cleanVtt(req.body && req.body.captions, review.duration_seconds);
    await db.runAsync('UPDATE video_reviews SET captions = ?, captions_status = ? WHERE id = ?', [vtt, vtt ? 'ready' : 'none', review.id]);
    res.json({ captions: vtt, captions_status: vtt ? 'ready' : 'none' });
  }));

  // ---------- Reports and blocks ----------
  const REPORT_KINDS = { chat: 'chat_messages', review: 'video_reviews', rating: 'movie_ratings', user: 'users' };
  app.post('/api/reports', authenticateToken, reportLimiter, ah(async (req, res) => {
    const b = req.body || {};
    const table = REPORT_KINDS[b.kind];
    if (!table) throw new HttpError(400, 'Pick what you are reporting');
    const targetId = toId(b.id, 'item');
    const reason = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 500) || null;
    let targetUser; let groupId = null;
    if (b.kind === 'user') {
      targetUser = targetId;
      const shared = await db.getAsync(
        `SELECT a.group_id FROM group_members a JOIN group_members b ON b.group_id = a.group_id WHERE a.user_id = ? AND b.user_id = ? LIMIT 1`,
        [req.user.id, targetId]);
      if (!shared) throw new HttpError(404, 'Person not found');
      groupId = shared.group_id;
    } else {
      const row = await db.getAsync(`SELECT t.user_id, ms.group_id, ms.id AS session_id FROM ${table} t JOIN movie_sessions ms ON ms.id = t.session_id WHERE t.id = ?`, [targetId]);
      if (!row) throw new HttpError(404, 'Post not found');
      await loadSessionAccess(row.session_id, req.user.id);
      targetUser = row.user_id;
      groupId = row.group_id;
    }
    if (targetUser === req.user.id) throw new HttpError(400, "You can't report yourself");
    const { lastID } = await db.runAsync(
      'INSERT INTO reports (reporter_id, kind, target_id, target_user_id, group_id, reason) VALUES (?, ?, ?, ?, ?, ?)',
      [req.user.id, b.kind, targetId, targetUser, groupId, reason]);
    // The club leader and the server owner hear about it; the reporter stays private
    const group = groupId ? await db.getAsync('SELECT created_by, name FROM groups WHERE id = ?', [groupId]) : null;
    const admins = String(process.env.ADMIN_USER_IDS || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
    const notifyIds = [...new Set([...(group && group.created_by !== targetUser ? [group.created_by] : []), ...admins])].filter(id => id !== req.user.id);
    await notify(() => notificationService.createNotification(notifyIds, 'report', 'A post was reported',
      `Someone reported a ${b.kind === 'user' ? 'member' : b.kind === 'chat' ? 'chat message' : b.kind === 'review' ? 'video review' : 'written review'}${group ? ` in ${group.name}` : ''}. Please take a look.`,
      null, groupId));
    res.status(201).json({ id: lastID, message: 'Thanks. The club leader will take a look.' });
  }));

  async function loadSessionAccess(sessionId, userId) {
    const s2 = await db.getAsync('SELECT group_id FROM movie_sessions WHERE id = ?', [sessionId]);
    if (!s2) throw new HttpError(404, 'Post not found');
    const ok = await db.getAsync(
      'SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? UNION SELECT 1 FROM session_guests WHERE session_id = ? AND user_id = ?',
      [s2.group_id, userId, sessionId, userId]);
    if (!ok) throw new HttpError(404, 'Post not found');
  }

  async function blockedIds(userId) {
    return new Set((await db.allAsync('SELECT blocked_id FROM user_blocks WHERE blocker_id = ?', [userId])).map(r => r.blocked_id));
  }

  app.get('/api/me/blocks', authenticateToken, ah(async (req, res) => {
    const rows = await db.allAsync(
      `SELECT u.id AS user_id, ${nameSql('u')} AS username, u.avatar_kind, u.avatar_value, b.created_at
         FROM user_blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at DESC`, [req.user.id]);
    res.json(rows.map(withAvatar));
  }));

  app.post('/api/me/blocks', authenticateToken, ah(async (req, res) => {
    const userId = toId(req.body && req.body.userId, 'person');
    if (userId === req.user.id) throw new HttpError(400, "You can't block yourself");
    if (!(await db.getAsync('SELECT 1 FROM users WHERE id = ?', [userId]))) throw new HttpError(404, 'Person not found');
    await db.runAsync('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)', [req.user.id, userId]);
    res.status(201).json({ blocked: true });
  }));

  app.delete('/api/me/blocks/:userId', authenticateToken, ah(async (req, res) => {
    await db.runAsync('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [req.user.id, toId(req.params.userId, 'person')]);
    res.json({ blocked: false });
  }));

  // ---------- Privacy: profile visibility and profiles ----------
  app.put('/api/me/visibility', authenticateToken, ah(async (req, res) => {
    const v = req.body && req.body.visibility;
    if (!['club', 'link'].includes(v)) throw new HttpError(400, 'Pick clubmates only or anyone with the link');
    await db.runAsync('UPDATE users SET profile_visibility = ? WHERE id = ?', [v, req.user.id]);
    res.json({ visibility: v });
  }));

  // Someone's profile: clubmates always; anyone signed in with the link if they allow it
  app.get('/api/people/:username', authenticateToken, ah(async (req, res) => {
    const person = await db.getAsync('SELECT * FROM users WHERE username = ? AND deleted_at IS NULL', [String(req.params.username).slice(0, 40)]);
    if (!person) throw new HttpError(404, 'Profile not found');
    const self = person.id === req.user.id;
    const clubmate = self || Boolean(await db.getAsync(
      'SELECT 1 FROM group_members a JOIN group_members b ON b.group_id = a.group_id WHERE a.user_id = ? AND b.user_id = ? LIMIT 1',
      [req.user.id, person.id]));
    if (!clubmate && person.profile_visibility !== 'link') throw new HttpError(404, 'Profile not found');
    if (!self && (await blockedIds(person.id)).has(req.user.id)) throw new HttpError(404, 'Profile not found');
    const favorites = await db.allAsync('SELECT tmdb_id, title, poster_path, release_year FROM favorites WHERE user_id = ? ORDER BY slot', [person.id]);
    const reviews = await db.allAsync(
      `SELECT s.movie_title, s.poster_path, s.release_year, r.stars, r.review, r.updated_at
         FROM movie_ratings r JOIN movie_sessions ms ON ms.id = r.session_id JOIN movie_suggestions s ON s.id = ms.selected_movie_id
        WHERE r.user_id = ? ORDER BY r.updated_at DESC LIMIT 30`, [person.id]);
    const name = (await db.getAsync(`SELECT ${nameSql('u')} AS n FROM users u WHERE u.id = ?`, [person.id])).n;
    res.json({
      user_id: person.id,
      username: name,
      avatar: avatarOf(person),
      all_time: allTimeOf(person),
      favorites,
      watched: reviews.length,
      reviews,
      is_clubmate: clubmate && !self,
    });
  }));

  // ---------- Account security ----------
  app.put('/api/me/password', authenticateToken, authLimiter, ah(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const me = await db.getAsync('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!currentPassword || !(await bcrypt.compare(String(currentPassword), me.password_hash))) {
      throw new HttpError(400, 'Your current password is not right');
    }
    const problem = validatePassword(String(newPassword || ''));
    if (problem) throw new HttpError(400, problem);
    const hash = await bcrypt.hash(String(newPassword), 10);
    // A new password signs out every other device
    await db.runAsync('UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 0) + 1 WHERE id = ?', [hash, me.id]);
    const fresh = await db.getAsync('SELECT id, username, email, token_version FROM users WHERE id = ?', [me.id]);
    res.json({ token: signLogin(fresh), message: 'Password changed. Other devices are signed out.' });
  }));

  app.post('/api/me/logout-all', authenticateToken, ah(async (req, res) => {
    await db.runAsync('UPDATE users SET token_version = COALESCE(token_version, 0) + 1 WHERE id = ?', [req.user.id]);
    res.json({ message: 'Signed out on every device' });
  }));

  // ---------- Download My Data ----------
  app.get('/api/me/export', authenticateToken, ah(async (req, res) => {
    const me = req.user.id;
    const q = (sql, params = [me]) => db.allAsync(sql, params);
    const reviews = await q(
      `SELECT vr.id, vr.created_at, vr.duration_seconds, vr.video_path, vr.captions, s.movie_title, g.name AS club
         FROM video_reviews vr JOIN movie_sessions ms ON ms.id = vr.session_id JOIN groups g ON g.id = ms.group_id
         LEFT JOIN movie_suggestions s ON s.id = ms.selected_movie_id WHERE vr.user_id = ?`);
    const data = {
      exported_at: new Date().toISOString(),
      account: await accountView(me),
      clubs: await q('SELECT g.name, gm.joined_at FROM group_members gm JOIN groups g ON g.id = gm.group_id WHERE gm.user_id = ?'),
      ratings: await q(
        `SELECT s.movie_title, s.release_year, r.stars, r.review, r.updated_at, g.name AS club FROM movie_ratings r
           JOIN movie_sessions ms ON ms.id = r.session_id JOIN groups g ON g.id = ms.group_id
           LEFT JOIN movie_suggestions s ON s.id = ms.selected_movie_id WHERE r.user_id = ?`),
      suggestions: await q('SELECT movie_title, release_year, tmdb_id, created_at FROM movie_suggestions WHERE user_id = ?'),
      video_reviews: reviews.map(r => ({
        movie: r.movie_title, club: r.club, created_at: r.created_at, duration_seconds: r.duration_seconds, captions: r.captions,
        // Download links work for a limited time
        video_url: `${config.publicApiUrl ? config.publicApiUrl.replace(/\/$/, '') : ''}${links.signMedia(r.video_path, me)}`,
      })),
      chat_messages: await q('SELECT content, message_type, created_at FROM chat_messages WHERE user_id = ? AND is_review = 0'),
      favorites: await q('SELECT title, release_year, slot FROM favorites WHERE user_id = ?'),
      watchlist: await q('SELECT title, release_year, added_at FROM watchlist WHERE user_id = ?').catch(() => []),
      letterboxd: await q('SELECT title, year, rating, watched_on, seen, on_watchlist FROM personal_films WHERE user_id = ?'),
      predictions: await q('SELECT session_id, guess, created_at FROM score_predictions WHERE user_id = ?'),
      blocked: (await q('SELECT blocked_id FROM user_blocks WHERE blocker_id = ?')).length,
    };
    res.set('Content-Disposition', 'attachment; filename="reel-society-my-data.json"');
    res.json(data);
  }));

  // ---------- Delete Account ----------
  // Your account, picture, ratings, reviews, videos, chat messages and lists are deleted.
  // Movie nights you were part of stay in your clubs' history, shown as "Former member".
  // Clubs you lead pass to the member who joined earliest; clubs where you're alone are deleted.
  app.delete('/api/me', authenticateToken, authLimiter, ah(async (req, res) => {
    const me = await db.getAsync('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!req.body || !(await bcrypt.compare(String(req.body.password || ''), me.password_hash))) {
      throw new HttpError(400, 'Enter your password to delete your account');
    }
    await removeAccount(me);
    res.json({ deleted: true });
  }));

  // Deletes a person's account and everything they posted; used by Delete Account and by
  // the server owner removing someone who broke the Community Rules
  async function removeAccount(me) {
    const files = (await db.allAsync(
      'SELECT video_path AS p FROM video_reviews WHERE user_id = ? UNION SELECT video_path FROM chat_messages WHERE user_id = ? AND video_path IS NOT NULL',
      [me.id, me.id])).map(r => r.p).filter(Boolean);
    const led = await db.allAsync('SELECT id FROM groups WHERE created_by = ?', [me.id]);
    for (const g of led) {
      const next = await db.getAsync('SELECT user_id FROM group_members WHERE group_id = ? AND user_id != ? ORDER BY joined_at, user_id LIMIT 1', [g.id, me.id]);
      if (next) await db.runAsync('UPDATE groups SET created_by = ? WHERE id = ?', [next.user_id, g.id]);
      else await deleteClub(g.id);
    }
    await db.transaction(async () => {
      for (const sql of [
        'DELETE FROM video_reviews WHERE user_id = ?', 'DELETE FROM chat_messages WHERE user_id = ?', 'DELETE FROM movie_ratings WHERE user_id = ?',
        'DELETE FROM group_members WHERE user_id = ?', 'DELETE FROM pending_members WHERE user_id = ?', 'DELETE FROM session_guests WHERE user_id = ?',
        'DELETE FROM favorites WHERE user_id = ?', 'DELETE FROM watchlist WHERE user_id = ?', 'DELETE FROM personal_films WHERE user_id = ?',
        'DELETE FROM score_predictions WHERE user_id = ?', 'DELETE FROM hot_take_votes WHERE user_id = ?', 'DELETE FROM notifications WHERE user_id = ?',
        'DELETE FROM user_blocks WHERE blocker_id = ? OR blocked_id = ?',
      ]) await db.runAsync(sql, sql.includes(' OR ') ? [me.id, me.id] : [me.id]);
      const tag = crypto.randomBytes(8).toString('hex');
      await db.runAsync(
        `UPDATE users SET username = ?, email = ?, password_hash = ?, real_name = 'Former member', show_real_name = 1,
                avatar_kind = NULL, avatar_value = NULL, fav_movie_tmdb_id = NULL, fav_movie_title = NULL, fav_movie_poster = NULL,
                fav_movie_year = NULL, fav_director_id = NULL, fav_director_name = NULL, fav_genres = NULL, avoid_genres = NULL,
                token_version = COALESCE(token_version, 0) + 1, profile_visibility = 'club', deleted_at = ? WHERE id = ?`,
        [`former-${tag}`, `former-${tag}@deleted.invalid`, `!${crypto.randomBytes(24).toString('hex')}`, new Date().toISOString(), me.id]);
    });
    if (me.avatar_kind === 'photo' && /^avatar-[a-f0-9]{24}\.(jpg|png|webp)$/.test(me.avatar_value || '')) {
      fs.unlink(path.join(avatarDir, me.avatar_value), () => {});
    }
    for (const f of files) fs.unlink(path.join(uploadDir, path.basename(f)), () => {});
  }


  // ---------- Send Feedback, and the owner's view of feedback and reports ----------
  function adminIds() {
    return String(process.env.ADMIN_USER_IDS || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
  }
  const feedbackDir = path.join(uploadDir, 'feedback');
  fs.mkdirSync(feedbackDir, { recursive: true });
  const feedbackLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Thanks for all the feedback. Please try again in a little while.' } });

  app.post('/api/feedback', authenticateToken, feedbackLimiter, avatarUpload.single('screenshot'), ah(async (req, res) => {
    const kind = req.body.kind === 'idea' ? 'idea' : 'bug';
    const message = String(req.body.message || '').replace(/\r\n?/g, '\n').trim().slice(0, 4000);
    if (message.length < 3) throw new HttpError(400, 'Tell us a little about it');
    let shot = null;
    if (req.file) {
      const k = imageKind(req.file.buffer);
      if (!k) throw new HttpError(400, 'The screenshot needs to be a JPEG, PNG or WebP picture');
      const cleanShot = stripImageMetadata(req.file.buffer, k);
      if (!cleanShot) throw new HttpError(400, "That screenshot couldn't be read. Try another one.");
      shot = `feedback-${crypto.randomBytes(12).toString('hex')}.${k}`;
      await fs.promises.writeFile(path.join(feedbackDir, shot), cleanShot);
    }
    const clean = (v, n) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n) || null;
    const { lastID } = await db.runAsync(
      'INSERT INTO feedback (user_id, kind, message, screenshot, app_version, device) VALUES (?, ?, ?, ?, ?, ?)',
      [req.user.id, kind, message, shot, clean(req.body.appVersion, 40), clean(req.body.device, 120)]);
    await notify(() => notificationService.createNotification(adminIds(), 'feedback', kind === 'idea' ? 'New idea' : 'New bug report',
      message.slice(0, 120)));
    res.status(201).json({ id: lastID, message: 'Thanks! Your feedback was sent.' });
  }));

  function requireAdmin(req, res, next) {
    if (!adminIds().includes(req.user.id)) return next(new HttpError(404, 'Not found'));
    next();
  }

  app.get('/api/admin/inbox', authenticateToken, requireAdmin, ah(async (req, res) => {
    const feedback = await db.allAsync(
      `SELECT f.id, f.kind, f.message, f.screenshot, f.app_version, f.device, f.status, f.created_at, ${nameSql('u')} AS username
         FROM feedback f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.created_at DESC LIMIT 200`);
    const reports = await db.allAsync(
      `SELECT r.id, r.kind, r.target_id, r.reason, r.status, r.created_at, g.name AS club,
              ${nameSql('t')} AS reported_user, r.target_user_id
         FROM reports r LEFT JOIN groups g ON g.id = r.group_id LEFT JOIN users t ON t.id = r.target_user_id
        ORDER BY r.created_at DESC LIMIT 200`);
    // What was reported, so it can be judged here without joining the club
    for (const r of reports) {
      if (r.kind === 'chat') {
        const m = await db.getAsync('SELECT content, video_path FROM chat_messages WHERE id = ?', [r.target_id]);
        r.content = m ? m.content : null;
        r.video_url = m && m.video_path ? links.signMedia(m.video_path, req.user.id) : null;
        r.gone = !m;
      } else if (r.kind === 'review') {
        const v = await db.getAsync('SELECT video_path, captions FROM video_reviews WHERE id = ?', [r.target_id]);
        r.content = v && v.captions ? v.captions.replace(/^WEBVTT\s*/, '').replace(/[\d:.]+ --> [\d:.]+\n/g, '').trim() : null;
        r.video_url = v ? links.signMedia(v.video_path, req.user.id) : null;
        r.gone = !v;
      } else if (r.kind === 'rating') {
        const x = await db.getAsync('SELECT stars, review FROM movie_ratings WHERE id = ?', [r.target_id]);
        r.content = x ? `${x.stars} stars. ${x.review || ''}`.trim() : null;
        r.gone = !x;
      }
    }
    res.json({
      feedback: feedback.map(f => ({ ...f, screenshot_url: f.screenshot ? `/api/admin/feedback/${f.id}/screenshot` : null })),
      reports,
    });
  }));

  app.get('/api/admin/feedback/:id/screenshot', authenticateToken, requireAdmin, ah(async (req, res) => {
    const row = await db.getAsync('SELECT screenshot FROM feedback WHERE id = ?', [toId(req.params.id, 'feedback')]);
    const m = row && /^feedback-[a-f0-9]{24}\.(jpg|png|webp)$/.exec(row.screenshot || '');
    if (!m) throw new HttpError(404, 'Not found');
    res.set('Content-Type', { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[m[1]]);
    res.set('X-Content-Type-Options', 'nosniff');
    res.sendFile(path.join(feedbackDir, row.screenshot));
  }));

  // Remove a reported post for everyone
  app.post('/api/admin/reports/:id/remove-post', authenticateToken, requireAdmin, ah(async (req, res) => {
    const r = await db.getAsync('SELECT * FROM reports WHERE id = ?', [toId(req.params.id, 'report')]);
    if (!r || r.kind === 'user') throw new HttpError(404, 'Post not found');
    if (r.kind === 'chat') {
      const m = await db.getAsync('SELECT * FROM chat_messages WHERE id = ?', [r.target_id]);
      if (m) {
        await db.runAsync('DELETE FROM chat_messages WHERE id = ?', [m.id]);
        if (m.video_path && !m.is_review) fs.unlink(path.join(uploadDir, path.basename(m.video_path)), () => {});
      }
    } else if (r.kind === 'review') {
      const v = await db.getAsync('SELECT * FROM video_reviews WHERE id = ?', [r.target_id]);
      if (v) {
        await db.transaction(async () => {
          await db.runAsync('DELETE FROM video_reviews WHERE id = ?', [v.id]);
          await db.runAsync('DELETE FROM chat_messages WHERE session_id = ? AND user_id = ? AND is_review = 1', [v.session_id, v.user_id]);
        });
        fs.unlink(path.join(uploadDir, path.basename(v.video_path)), () => {});
      }
    } else if (r.kind === 'rating') {
      await db.runAsync('UPDATE movie_ratings SET review = NULL WHERE id = ?', [r.target_id]);
    }
    await db.runAsync("UPDATE reports SET status = 'done' WHERE kind = ? AND target_id = ?", [r.kind, r.target_id]);
    res.json({ removed: true });
  }));

  // Remove the account of someone who broke the Community Rules
  app.post('/api/admin/users/:id/remove', authenticateToken, requireAdmin, ah(async (req, res) => {
    const id = toId(req.params.id, 'person');
    if (id === req.user.id) throw new HttpError(400, "You can't remove your own account here");
    const person = await db.getAsync('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [id]);
    if (!person) throw new HttpError(404, 'Person not found');
    await removeAccount(person);
    await db.runAsync("UPDATE reports SET status = 'done' WHERE target_user_id = ?", [id]);
    res.json({ removed: true });
  }));

  app.put('/api/admin/:kind/:id', authenticateToken, requireAdmin, ah(async (req, res) => {
    const table = { feedback: 'feedback', reports: 'reports' }[req.params.kind];
    if (!table) throw new HttpError(404, 'Not found');
    const status = ['new', 'open', 'done'].includes(req.body && req.body.status) ? req.body.status : null;
    if (!status) throw new HttpError(400, 'Status is new, open or done');
    await db.runAsync(`UPDATE ${table} SET status = ? WHERE id = ?`, [status, toId(req.params.id, 'item')]);
    res.json({ status });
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
      `SELECT r.user_id, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, u.avatar_kind, u.avatar_value, r.stars, r.review, r.updated_at
         FROM movie_ratings r JOIN users u ON u.id = r.user_id
        WHERE r.session_id = ? ORDER BY r.updated_at DESC`,
      [session.id]
    );
    const watched = await db.getAsync('SELECT has_watched FROM user_watch_status WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]);
    const canRead = Boolean(watched && watched.has_watched);
    const count = rows.length;
    const average = count ? Math.round((rows.reduce((t, r) => t + r.stars, 0) / count) * 10) / 10 : null;
    const mine = rows.find(r => r.user_id === req.user.id) || null;
    const hiddenRaters = await blockedIds(req.user.id);
    res.json({
      average,
      count,
      locked: !canRead,
      mine: mine && { stars: mine.stars, review: mine.review, updated_at: mine.updated_at },
      ratings: rows.filter(r => !hiddenRaters.has(r.user_id)).map(r => ({
        user_id: r.user_id,
        username: displayName(r.username),
        avatar: avatarOf(r),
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
           (CASE WHEN pu.show_real_name = 1 AND LENGTH(pu.real_name) > 0 THEN pu.real_name ELSE pu.username END) AS picked_by,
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
      `SELECT ms.id, s.movie_title, s.poster_path, (CASE WHEN pu.show_real_name = 1 AND LENGTH(pu.real_name) > 0 THEN pu.real_name ELSE pu.username END) AS picker,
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
      `SELECT u.id, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, u.avatar_kind, u.avatar_value, u.fav_genres, u.username AS handle FROM group_members gm JOIN users u ON u.id = gm.user_id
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
          ? displayName((await db.getAsync('SELECT (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username FROM movie_suggestions s JOIN users u ON u.id = s.user_id WHERE s.id = ?', [active.selected_movie_id]) || {}).username || '')
          : null,
        watched_count: counts.watched,
        suggestion_count: counts.suggestions,
        voter_count: counts.voters,
        slots: active.status === 'voting' ? await slotsWithVotes(active.id, me) : [],
      };
    }
    const past = await db.allAsync(
      `SELECT ms.id AS session_id, ms.status, s.movie_title, s.poster_path, s.tmdb_id, (CASE WHEN pu.show_real_name = 1 AND LENGTH(pu.real_name) > 0 THEN pu.real_name ELSE pu.username END) AS picked_by,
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
        `SELECT (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, r.stars, r.review FROM movie_ratings r JOIN users u ON u.id = r.user_id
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
        theme: themeOf(g),
      },
      members: members.map(m => ({ id: m.id, username: displayName(m.username), handle: m.handle, avatar: avatarOf(m) })),
      // What the club's members said they love, most-loved first, for picking a theme
      favorite_genres: clubGenres(members),
      active: activeOut,
      history,
      year: { year, ...(await clubYear(g.id, year)) },
      hall_of_fame: await hallOfFame(g.id),
      pick_history: await pickHistory(g.id),
    });
  }));

  // The club's best and worst rated movies ever, and whose picks score best
  async function hallOfFame(groupId) {
    const rated = await db.allAsync(
      `SELECT ms.id AS session_id, s.movie_title, s.poster_path, s.user_id AS picker_id,
              ${nameSql('u')} AS picker, AVG(r.stars) AS average, COUNT(r.id) AS ratings
         FROM movie_sessions ms
         JOIN movie_suggestions s ON s.id = ms.selected_movie_id
         JOIN movie_ratings r ON r.session_id = ms.id
         LEFT JOIN users u ON u.id = s.user_id
        WHERE ms.group_id = ?
        GROUP BY ms.id`, [groupId]);
    const round = n => Math.round(n * 10) / 10;
    const out = r => ({ session_id: r.session_id, movie_title: r.movie_title, poster_path: r.poster_path, average: round(r.average), ratings: r.ratings, picked_by: r.picker });
    const best = [...rated].sort((a, b) => b.average - a.average || b.ratings - a.ratings).slice(0, 3);
    const worst = rated.length >= 2 ? [...rated].sort((a, b) => a.average - b.average || b.ratings - a.ratings)[0] : null;
    const byPicker = new Map();
    for (const r of rated) {
      if (!r.picker_id) continue;
      const e = byPicker.get(r.picker_id) || { username: r.picker, list: [] };
      e.list.push(r.average);
      byPicker.set(r.picker_id, e);
    }
    const pickers = [...byPicker.values()].filter(e => e.list.length >= 2)
      .map(e => ({ username: e.username, average: round(e.list.reduce((t, x) => t + x, 0) / e.list.length), picks: e.list.length }))
      .sort((a, b) => b.average - a.average || b.picks - a.picks);
    return {
      best: best.map(out),
      worst: worst && !best.some(b => b.session_id === worst.session_id) ? out(worst) : null,
      best_picker: pickers[0] || null,
      movies_rated: rated.length,
    };
  }

  // How often the wheel has landed on each member's suggestion
  async function pickHistory(groupId) {
    const rows = await db.allAsync(
      `SELECT u.id AS user_id, ${nameSql('u')} AS username,
              (SELECT COUNT(*) FROM movie_suggestions s JOIN movie_sessions ms ON ms.id = s.session_id
                WHERE ms.group_id = gm.group_id AND s.user_id = u.id) AS suggested,
              (SELECT COUNT(*) FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
                WHERE ms.group_id = gm.group_id AND s.user_id = u.id) AS picked,
              (SELECT MAX(ms.created_at) FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id
                WHERE ms.group_id = gm.group_id AND s.user_id = u.id) AS last_picked
         FROM group_members gm JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = ?`, [groupId]);
    return rows.sort((a, b) => b.picked - a.picked || b.suggested - a.suggested || String(a.username).localeCompare(String(b.username)));
  }

  // ---------- Profile: favorites, watchlist, Letterboxd, stats, taste match, badges ----------
  const titleKey = t => String(t || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
  const cleanPoster = p => (typeof p === 'string' && /^\/[A-Za-z0-9._-]+$/.test(p) ? p : null);
  const cleanYear = y => (/^\d{4}$/.test(String(y ?? '')) ? String(y) : null);

  function cleanMovie(m) {
    const tmdbId = Number(m && (m.tmdbId ?? m.tmdb_id));
    const title = String((m && (m.title ?? m.movie_title)) || '').trim().slice(0, 200);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !title) throw new HttpError(400, 'Each movie needs a TMDB id and a title');
    return { tmdbId, title, posterPath: cleanPoster(m.posterPath ?? m.poster_path), releaseYear: cleanYear(m.releaseYear ?? m.release_year) };
  }

  // Up to four favorites, in order
  app.put('/api/me/favorites', authenticateToken, ah(async (req, res) => {
    const list = Array.isArray(req.body && req.body.favorites) ? req.body.favorites : null;
    if (!list || list.length > 4) throw new HttpError(400, 'Pick up to 4 favorites');
    const movies = list.map(cleanMovie);
    if (new Set(movies.map(m => m.tmdbId)).size !== movies.length) throw new HttpError(400, 'Each favorite can only be picked once');
    await db.transaction(async () => {
      await db.runAsync('DELETE FROM favorites WHERE user_id = ?', [req.user.id]);
      for (const [i, m] of movies.entries()) {
        await db.runAsync('INSERT INTO favorites (user_id, slot, tmdb_id, title, poster_path, release_year) VALUES (?, ?, ?, ?, ?, ?)',
          [req.user.id, i + 1, m.tmdbId, m.title, m.posterPath, m.releaseYear]);
      }
    });
    res.json(await db.allAsync('SELECT slot, tmdb_id, title, poster_path, release_year FROM favorites WHERE user_id = ? ORDER BY slot', [req.user.id]));
  }));

  // Favorite movie and director of all time, favorite genres and genres to avoid.
  // Only the fields sent change; null clears one.
  app.put('/api/me/tastes', authenticateToken, ah(async (req, res) => {
    const body = req.body || {};
    const sets = {};
    if ('movie' in body) {
      const m = body.movie ? cleanMovie(body.movie) : null;
      Object.assign(sets, { fav_movie_tmdb_id: m && m.tmdbId, fav_movie_title: m && m.title, fav_movie_poster: m && m.posterPath, fav_movie_year: m && m.releaseYear });
    }
    if ('director' in body) {
      let d = null;
      if (body.director) {
        const name = String(body.director.name || '').replace(/\s+/g, ' ').trim().slice(0, 100);
        if (!name) throw new HttpError(400, 'Pick a director from the search');
        d = { id: toId(body.director.id, 'director'), name };
      }
      Object.assign(sets, { fav_director_id: d && d.id, fav_director_name: d && d.name });
    }
    const known = new Set(GENRES.map(g => g[0]));
    const genres = (key, max, label) => {
      const list = body[key] == null ? [] : body[key];
      if (!Array.isArray(list)) throw new HttpError(400, `Pick ${label} from the list`);
      const ids = [...new Set(list.map(Number))];
      if (ids.some(id => !known.has(id))) throw new HttpError(400, `Pick ${label} from the list`);
      if (ids.length > max) throw new HttpError(400, `Pick up to ${max} ${label}`);
      return ids.length ? ids.join(',') : null;
    };
    if ('favoriteGenres' in body) sets.fav_genres = genres('favoriteGenres', 3, 'favorite genres');
    if ('avoidGenres' in body) sets.avoid_genres = genres('avoidGenres', 5, 'genres to avoid');
    const fav = genreList(sets.fav_genres);
    if (fav.length && genreList(sets.avoid_genres).some(id => fav.includes(id))) {
      throw new HttpError(400, 'A genre can\'t be both a favorite and one to avoid');
    }
    const cols = Object.keys(sets);
    if (cols.length) {
      await db.runAsync(`UPDATE users SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map(c => sets[c]), req.user.id]);
    }
    res.json((await accountView(req.user.id)).all_time);
  }));

  // Profile picture: a photo (JPEG, PNG or WebP, up to 3 MB) or a movie-style avatar
  app.post('/api/me/avatar', authenticateToken, avatarUpload.single('photo'), ah(async (req, res) => {
    const kind = req.file && imageKind(req.file.buffer);
    if (!kind) throw new HttpError(400, 'Pick a JPEG, PNG or WebP picture');
    const clean = stripImageMetadata(req.file.buffer, kind);
    if (!clean) throw new HttpError(400, "That picture couldn't be read. Try another one.");
    const name = `avatar-${crypto.randomBytes(12).toString('hex')}.${kind}`;
    await fs.promises.writeFile(path.join(avatarDir, name), clean);
    await setAvatar(req.user.id, 'photo', name);
    res.json({ avatar: avatarOf({ avatar_kind: 'photo', avatar_value: name }) });
  }));

  app.put('/api/me/avatar', authenticateToken, ah(async (req, res) => {
    const id = String((req.body && req.body.preset) || '');
    if (!AVATAR_PRESETS.includes(id)) throw new HttpError(400, 'Pick one of the avatars');
    await setAvatar(req.user.id, 'preset', id);
    res.json({ avatar: { kind: 'preset', id } });
  }));

  app.delete('/api/me/avatar', authenticateToken, ah(async (req, res) => {
    await setAvatar(req.user.id, null, null);
    res.json({ avatar: null });
  }));

  async function setAvatar(userId, kind, value) {
    const old = await db.getAsync('SELECT avatar_kind, avatar_value FROM users WHERE id = ?', [userId]);
    await db.runAsync('UPDATE users SET avatar_kind = ?, avatar_value = ? WHERE id = ?', [kind, value, userId]);
    const before = avatarOf(old);
    if (before && before.kind === 'photo' && old.avatar_value !== value) {
      fs.unlink(path.join(avatarDir, old.avatar_value), () => {});
    }
  }

  app.get('/api/me/watchlist', authenticateToken, ah(async (req, res) => {
    res.json(await watchlistFor(req.user.id));
  }));

  async function watchlistFor(userId) {
    const own = await db.allAsync('SELECT id, tmdb_id, title, poster_path, release_year, added_at FROM watchlist WHERE user_id = ? ORDER BY added_at DESC, id DESC', [userId]);
    const imported = await db.allAsync(
      "SELECT title, year FROM personal_films WHERE user_id = ? AND on_watchlist = 1 ORDER BY title COLLATE NOCASE LIMIT 500", [userId]);
    const ownKeys = new Set(own.map(w => `${titleKey(w.title)}|${w.release_year || ''}`));
    return [
      ...own.map(w => ({ ...w, source: 'app' })),
      ...imported.filter(f => !ownKeys.has(`${titleKey(f.title)}|${f.year || ''}`))
        .map(f => ({ id: null, tmdb_id: null, title: f.title, poster_path: null, release_year: f.year, source: 'letterboxd' })),
    ];
  }

  app.post('/api/me/watchlist', authenticateToken, ah(async (req, res) => {
    const m = cleanMovie(req.body);
    const { count } = await db.getAsync('SELECT COUNT(*) AS count FROM watchlist WHERE user_id = ?', [req.user.id]);
    if (count >= 500) throw new HttpError(400, 'Your watchlist is full (500 movies)');
    await db.runAsync(
      `INSERT INTO watchlist (user_id, tmdb_id, title, poster_path, release_year) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, tmdb_id) DO NOTHING`, [req.user.id, m.tmdbId, m.title, m.posterPath, m.releaseYear]);
    res.status(201).json(await watchlistFor(req.user.id));
  }));

  app.delete('/api/me/watchlist/:tmdbId', authenticateToken, ah(async (req, res) => {
    await db.runAsync('DELETE FROM watchlist WHERE user_id = ? AND tmdb_id = ?', [req.user.id, toId(req.params.tmdbId, 'TMDB id')]);
    res.json(await watchlistFor(req.user.id));
  }));

  // Letterboxd import: rows read from its export's watched, ratings and watchlist files.
  // Adds to what's already there; importing the same file again changes nothing.
  app.post('/api/me/letterboxd', authenticateToken, ah(async (req, res) => {
    const b = req.body || {};
    const lists = { watched: b.watched, ratings: b.ratings, watchlist: b.watchlist };
    const total = Object.values(lists).reduce((t, l) => t + (Array.isArray(l) ? l.length : 0), 0);
    if (total === 0) throw new HttpError(400, 'No movies found. Use watched.csv, ratings.csv or watchlist.csv from your Letterboxd export.');
    // The website sends a big export in batches of 1,000
    if (total > 2500) throw new HttpError(400, 'That export is too big to import at once');
    const { n: kept } = await db.getAsync('SELECT COUNT(*) AS n FROM personal_films WHERE user_id = ?', [req.user.id]);
    if (kept + total > 25000) throw new HttpError(400, 'That is more than 25,000 movies, which is as many as Reel Society keeps');
    let added = 0;
    await db.transaction(async () => {
      for (const [kind, rows] of Object.entries(lists)) {
        if (!Array.isArray(rows)) continue;
        for (const r of rows) {
          const title = String((r && r.name) || '').trim().slice(0, 200);
          const key = titleKey(title);
          if (!key) continue;
          const year = cleanYear(r.year);
          const watchedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) ? String(r.date) : null;
          let rating = Number(r.rating);
          rating = kind === 'ratings' && rating >= 0.5 && rating <= 5 ? Math.round(rating * 2) / 2 : null;
          const result = await db.runAsync(
            `INSERT INTO personal_films (user_id, title, title_key, year, rating, watched_on, seen, on_watchlist)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, title_key, year) DO UPDATE SET
               rating = COALESCE(excluded.rating, personal_films.rating),
               watched_on = COALESCE(personal_films.watched_on, excluded.watched_on),
               seen = MAX(personal_films.seen, excluded.seen),
               on_watchlist = CASE WHEN excluded.seen = 1 THEN 0 ELSE MAX(personal_films.on_watchlist, excluded.on_watchlist) END`,
            [req.user.id, title, key, year, rating, kind === 'watchlist' ? null : watchedOn,
              kind === 'watchlist' ? 0 : 1, kind === 'watchlist' ? 1 : 0]);
          added += result.changes > 0 ? 1 : 0;
        }
      }
    });
    res.json({ imported: added, summary: await letterboxdSummary(req.user.id) });
  }));

  app.delete('/api/me/letterboxd', authenticateToken, ah(async (req, res) => {
    await db.runAsync("DELETE FROM personal_films WHERE user_id = ? AND source = 'letterboxd'", [req.user.id]);
    res.json({ summary: await letterboxdSummary(req.user.id) });
  }));

  async function letterboxdSummary(userId) {
    const r = await db.getAsync(
      `SELECT SUM(seen) AS watched, SUM(CASE WHEN rating IS NOT NULL THEN 1 ELSE 0 END) AS rated, SUM(on_watchlist) AS watchlist
         FROM personal_films WHERE user_id = ?`, [userId]);
    return { watched: r.watched || 0, rated: r.rated || 0, watchlist: r.watchlist || 0 };
  }

  // Letterboxd films, newest first, for the profile's own history
  app.get('/api/me/letterboxd', authenticateToken, ah(async (req, res) => {
    const films = await db.allAsync(
      `SELECT title, year, rating, watched_on FROM personal_films WHERE user_id = ? AND seen = 1
        ORDER BY watched_on IS NULL, watched_on DESC, title COLLATE NOCASE LIMIT 500`, [req.user.id]);
    res.json({ summary: await letterboxdSummary(req.user.id), films });
  }));

  const BADGES = [
    ['first_spin', 'First Spin', 'Suggested a movie for your first movie night'],
    ['lucky_pick', 'Lucky Pick', 'The wheel landed on your suggestion'],
    ['movies_10', '10 Movies', 'Watched 10 movies with your clubs'],
    ['movies_50', '50 Movies', 'Watched 50 movies with your clubs'],
    ['movies_100', '100 Movies', 'Watched 100 movies with your clubs'],
    ['critic', 'Critic', 'Wrote 10 reviews'],
    ['five_stars', 'Five Stars', 'Gave a movie five stars'],
    ['veto_power', 'Veto Power', 'Used a veto'],
    ['party_goer', 'Party Goer', 'Watched a movie in Party Mode'],
    ['theme_month', 'Theme Night', 'Watched a movie during a themed month'],
    ['horror_month', 'Survived a Horror Month', 'Watched a movie during a Horror month'],
  ];

  // Everything the profile shows beyond the watched list and Year in Review
  app.get('/api/me/profile', authenticateToken, ah(async (req, res) => {
    const me = req.user.id;
    const favorites = await db.allAsync('SELECT slot, tmdb_id, title, poster_path, release_year FROM favorites WHERE user_id = ? ORDER BY slot', [me]);
    const watched = await db.allAsync(
      `${WATCHED_SELECT.replace('SELECT ms.id AS session_id', 'SELECT ms.id AS session_id, ms.watch_model, ms.theme_label, s.genre_ids, s.director_name, s.user_id AS picker_id')}`,
      { '@me': me });
    const rated = watched.filter(w => w.stars);
    const avg = list => list.length ? Math.round((list.reduce((t, x) => t + x, 0) / list.length) * 10) / 10 : null;

    const genreCount = {};
    for (const w of watched) for (const id of String(w.genre_ids || '').split(',').filter(Boolean)) {
      if (GENRE_NAMES[id]) genreCount[GENRE_NAMES[id]] = (genreCount[GENRE_NAMES[id]] || 0) + 1;
    }
    const favoriteGenres = Object.entries(genreCount).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, count]) => ({ name, count }));
    const directorCount = {};
    for (const w of watched) if (w.director_name) directorCount[w.director_name] = (directorCount[w.director_name] || 0) + 1;
    const topDirector = Object.entries(directorCount).sort((a, b) => b[1] - a[1])[0];

    // Taste match: how close your stars are to each clubmate's, on movies you both rated
    const pairs = await db.allAsync(
      `SELECT o.user_id, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, m.stars AS mine, o.stars AS theirs
         FROM movie_ratings m
         JOIN movie_ratings o ON o.session_id = m.session_id AND o.user_id != m.user_id
         JOIN users u ON u.id = o.user_id
        WHERE m.user_id = ?
          AND EXISTS (SELECT 1 FROM movie_sessions ms JOIN group_members a ON a.group_id = ms.group_id AND a.user_id = m.user_id
                       JOIN group_members b ON b.group_id = ms.group_id AND b.user_id = o.user_id WHERE ms.id = m.session_id)`, [me]);
    const byUser = {};
    for (const p of pairs) (byUser[p.user_id] = byUser[p.user_id] || { username: p.username, diffs: [] }).diffs.push(Math.abs(p.mine - p.theirs));
    const MIN_SHARED = 3;
    const tasteMatch = Object.entries(byUser)
      .filter(([, v]) => v.diffs.length >= MIN_SHARED)
      .map(([id, v]) => ({
        user_id: Number(id),
        username: displayName(v.username),
        match: Math.round(100 - (v.diffs.reduce((t, d) => t + d, 0) / v.diffs.length) * 25),
        shared: v.diffs.length,
      }))
      .sort((a, b) => b.match - a.match || b.shared - a.shared);

    const counts = await db.getAsync(
      `SELECT (SELECT COUNT(*) FROM movie_suggestions WHERE user_id = @me) AS suggestions,
              (SELECT COUNT(*) FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id WHERE s.user_id = @me) AS lucky,
              (SELECT COUNT(*) FROM movie_ratings WHERE user_id = @me AND review IS NOT NULL AND review != '') AS reviews,
              (SELECT COUNT(*) FROM session_vetoes WHERE user_id = @me) AS vetoes`, { '@me': me });
    const earned = {
      first_spin: counts.suggestions > 0,
      lucky_pick: counts.lucky > 0,
      movies_10: watched.length >= 10,
      movies_50: watched.length >= 50,
      movies_100: watched.length >= 100,
      critic: counts.reviews >= 10,
      five_stars: rated.some(w => w.stars === 5),
      veto_power: counts.vetoes > 0,
      party_goer: watched.some(w => w.watch_model === 'party'),
      theme_month: watched.some(w => w.theme_label),
      horror_month: watched.some(w => w.theme_label === 'Horror'),
    };

    const meRow = await db.getAsync('SELECT * FROM users WHERE id = ?', [me]);
    res.json({
      all_time: allTimeOf(meRow),
      favorites,
      stats: {
        watched: watched.length,
        average_rating: avg(rated.map(w => w.stars)),
        favorite_genres: favoriteGenres,
        top_director: topDirector ? { name: topDirector[0], count: topDirector[1] } : null,
      },
      taste_match: tasteMatch,
      taste_match_min: MIN_SHARED,
      badges: BADGES.map(([id, name, description]) => ({ id, name, description, earned: Boolean(earned[id]) })),
      watchlist: await watchlistFor(me),
      letterboxd: await letterboxdSummary(me),
    });
  }));

  // Seen-it marks for me only: which of these suggestions are in my own history
  async function seenKeys(userId) {
    const rows = await db.allAsync('SELECT title_key, year FROM personal_films WHERE user_id = ? AND seen = 1', [userId]);
    const set = new Set();
    for (const r of rows) { set.add(`${r.title_key}|${r.year || ''}`); set.add(`${r.title_key}|`); }
    return set;
  }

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
    // This year's most-watched genre and director, for the shareable card
    const genreCount = new Map();
    const directorCount = new Map();
    for (const w of watched) {
      const s2 = await db.getAsync(
        'SELECT s.genre_ids, s.director_name FROM movie_sessions ms JOIN movie_suggestions s ON s.id = ms.selected_movie_id WHERE ms.id = ?', [w.session_id]);
      if (!s2) continue;
      for (const id of genreList(s2.genre_ids)) genreCount.set(id, (genreCount.get(id) || 0) + 1);
      if (s2.director_name) directorCount.set(s2.director_name, (directorCount.get(s2.director_name) || 0) + 1);
    }
    const top = m => [...m].sort((a, b) => b[1] - a[1])[0];
    const g1 = top(genreCount);
    const d1 = top(directorCount);
    res.json({
      year,
      favorite_genre: g1 ? GENRE_NAMES[g1[0]] || null : null,
      top_director: d1 ? d1[0] : null,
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
      await notify(async () => notificationService.notifyUserWatched(
        session.id, session.group_id, req.user.id, await publicName(req.user.id), movie ? movie.movie_title : 'the movie'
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
              (SELECT GROUP_CONCAT((CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END), ', ') FROM time_votes tv JOIN users u ON u.id = tv.user_id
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
      const watched = await db.getAsync('SELECT has_watched FROM user_watch_status WHERE session_id = ? AND user_id = ?', [session.id, req.user.id]);
      if (!watched || !watched.has_watched) throw new HttpError(409, 'Mark the movie as watched first, then send your video or voice review');
      if (await db.getAsync('SELECT 1 FROM video_reviews WHERE session_id = ? AND user_id = ?', [session.id, req.user.id])) {
        throw new HttpError(409, 'You already submitted a review');
      }
      const duration = checkVideoLength(req.file, req.body.durationSeconds);
      // A video or a voice review; no written ones, so it feels like hearing from each other
      const kind = req.body.kind === 'voice' || isAudioFile(req.file) ? 'voice' : 'video';
      if (kind === 'voice' && videoKind(req.file.path) !== 'mp4') {
        const m4a = voiceToM4a(req.file.path);
        if (m4a) {
          req.file.path = m4a;
          req.file.filename = path.basename(m4a);
        }
      }
      const videoPath = `/uploads/videos/${req.file.filename}`;

      const reviewId = await db.transaction(async () => {
        const { lastID } = await db.runAsync(
          'INSERT INTO video_reviews (session_id, user_id, video_path, duration_seconds, kind) VALUES (?, ?, ?, ?, ?)',
          [session.id, req.user.id, videoPath, duration, kind]
        );
        await db.runAsync(
          'INSERT INTO chat_messages (session_id, user_id, message_type, video_path, is_review) VALUES (?, ?, ?, ?, 1)',
          [session.id, req.user.id, kind, videoPath]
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
      await notify(async () => notificationService.notifyReviewSubmitted(
        session.id, session.group_id, req.user.id, await publicName(req.user.id), movie ? movie.movie_title : 'the movie'
      ));

      // Automatic captions, made on this server, if whisper.cpp is set up
      if (captionService.isConfigured()) {
        await db.runAsync("UPDATE video_reviews SET captions_status = 'pending' WHERE id = ?", [reviewId]);
        captionService.transcribe(path.join(uploadDir, req.file.filename))
          .then(vtt => db.runAsync('UPDATE video_reviews SET captions = ?, captions_status = ? WHERE id = ? AND captions_status = ?',
            [vtt, vtt ? 'ready' : 'failed', reviewId, 'pending']))
          .catch(err => {
            console.error('Captions failed:', err.message);
            return db.runAsync("UPDATE video_reviews SET captions_status = 'failed' WHERE id = ? AND captions_status = 'pending'", [reviewId]);
          });
      }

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
      `SELECT vr.*, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username FROM video_reviews vr JOIN users u ON u.id = vr.user_id
        WHERE vr.session_id = ? ORDER BY vr.created_at ASC, vr.id ASC`,
      [sessionId]
    );
    const hidden = await blockedIds(req.user.id);
    res.json({ locked: false, reviews: reviews.filter(r => !hidden.has(r.user_id)).map(r => withVideoUrl(r, req.user.id)), review_count: count });
  }));

  // ==================== CHAT ====================

  app.get('/api/sessions/:sessionId/chat', authenticateToken, requireSessionMember, ah(async (req, res) => {
    const sessionId = req.movieSession.id;
    const mine = await db.getAsync('SELECT 1 FROM video_reviews WHERE session_id = ? AND user_id = ?', [sessionId, req.user.id]);
    if (!mine) return res.json({ locked: true, messages: [] });

    const after = Number(req.query.after) || 0;
    const messages = await db.allAsync(
      `SELECT cm.*, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, u.avatar_kind, u.avatar_value,
              vr.id AS review_id, vr.captions, vr.captions_status, vr.duration_seconds, vr.kind AS review_kind
         FROM chat_messages cm JOIN users u ON u.id = cm.user_id
         LEFT JOIN video_reviews vr ON cm.is_review = 1 AND vr.session_id = cm.session_id AND vr.user_id = cm.user_id
        WHERE cm.session_id = ? AND cm.id > ?
        ORDER BY cm.created_at ASC, cm.id ASC LIMIT 500`,
      [sessionId, after]
    );
    const hidden = await blockedIds(req.user.id);
    res.json({ locked: false, messages: messages.filter(m => !hidden.has(m.user_id)).map(m => withAvatar(withVideoUrl(m, req.user.id))) });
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
        if (isAudioFile(req.file)) throw new HttpError(400, 'Send a video here. Voice recordings are for reviews.');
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
      await notify(async () => notificationService.notifyChatMessage(session.id, session.group_id, req.user.id, await publicName(req.user.id), msgType));

      const message = await db.getAsync(
        'SELECT cm.*, (CASE WHEN u.show_real_name = 1 AND LENGTH(u.real_name) > 0 THEN u.real_name ELSE u.username END) AS username, u.avatar_kind, u.avatar_value FROM chat_messages cm JOIN users u ON u.id = cm.user_id WHERE cm.id = ?',
        [lastID]
      );
      res.status(201).json({ id: lastID, message: 'Message posted successfully', data: withAvatar(withVideoUrl(message, req.user.id)) });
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

  // Website pages like /club/3 open the website, which shows the right screen
  if (webDir) {
    app.get(/^\/(?!media\/|calendar\/|static\/).*/, (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDir, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const picture = err.field === 'photo' || err.field === 'screenshot';
      const tooBig = picture ? 'Pick a picture under 3 MB' : 'Video is too large (150 MB max)';
      const message = err.code === 'LIMIT_FILE_SIZE' ? tooBig : 'Upload failed';
      return res.status(status).json({ error: message });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too much to send at once' });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    if (err.status === 502 || err.status === 503) return res.status(err.status).json({ error: err.message });
    logError('Request failed', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}

module.exports = { createApp, HttpError, normalizeInviteCode };
