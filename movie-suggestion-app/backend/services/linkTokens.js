// Short-lived signed links for things a browser, video player or calendar app
// opens without our Authorization header: review videos and calendar feeds.
const jwt = require('jsonwebtoken');
const path = require('path');
const config = require('../config');

const MEDIA_TTL = '6h';
const CALENDAR_TTL = '45d';

function signMedia(videoPath, userId) {
  if (!videoPath) return null;
  const file = path.basename(videoPath);
  const token = jwt.sign({ purpose: 'media', f: file, u: userId }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: MEDIA_TTL,
  });
  return `/media/videos/${encodeURIComponent(file)}?t=${token}`;
}

function verifyMedia(file, token) {
  try {
    const p = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    return p.purpose === 'media' && p.f === file ? p : null;
  } catch {
    return null;
  }
}

function signCalendar(sessionId, userId) {
  return jwt.sign({ purpose: 'calendar', s: Number(sessionId), u: userId }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: CALENDAR_TTL,
  });
}

function verifyCalendar(sessionId, token) {
  try {
    const p = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    return p.purpose === 'calendar' && p.s === Number(sessionId) ? p : null;
  } catch {
    return null;
  }
}

module.exports = { signMedia, verifyMedia, signCalendar, verifyCalendar };
