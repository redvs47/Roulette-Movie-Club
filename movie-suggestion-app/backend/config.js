require('dotenv').config();

// Values that were published in this repo's history or shipped as examples.
// The server refuses to sign logins with any of them.
const KNOWN_BAD_SECRETS = new Set([
  'your-secret-key-change-this-in-production',
  'your-secret-key',
  'secret',
  'changeme',
]);

const PLACEHOLDER_PREFIX = 'your-';

function isPlaceholder(value) {
  return !value || value.trim() === '' || value.trim().toLowerCase().startsWith(PLACEHOLDER_PREFIX);
}

function loadJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || KNOWN_BAD_SECRETS.has(secret) || secret.length < 32) {
    throw new Error(
      'JWT_SECRET is missing, too short or a published placeholder.\n' +
      'Generate one with:\n' +
      "  node -e \"console.log(require('crypto').randomBytes(64).toString('hex'))\"\n" +
      'and put it in backend/.env (see .env.example).'
    );
  }
  return secret;
}

const config = {
  port: Number(process.env.PORT) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  get jwtSecret() {
    return loadJwtSecret();
  },
  // Where people open the web app (used for deep links in calendar events)
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  // Where calendar apps and video players can reach this API directly
  publicApiUrl: process.env.PUBLIC_API_URL || `http://localhost:${Number(process.env.PORT) || 3001}`,
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
  dbPath: process.env.DB_PATH || null,
  // Built website to serve from this server (the Docker image sets it)
  webDir: process.env.WEB_DIR || null,
  // Send plain http visitors to https (set by Docker; needs TRUST_PROXY behind a proxy)
  forceHttps: process.env.FORCE_HTTPS === 'true',
  uploadDir: process.env.UPLOAD_DIR || null,
  tmdb: {
    // A v4 "API Read Access Token" is preferred; a v3 "API Key" also works.
    readAccessToken: isPlaceholder(process.env.TMDB_READ_ACCESS_TOKEN) ? null : process.env.TMDB_READ_ACCESS_TOKEN,
    apiKey: isPlaceholder(process.env.TMDB_API_KEY) ? null : process.env.TMDB_API_KEY,
  },
  // Streaming availability ("where to watch"). Optional: without it the app falls back to TMDB's list.
  watchmode: {
    apiKey: isPlaceholder(process.env.WATCHMODE_API_KEY) ? null : process.env.WATCHMODE_API_KEY,
    region: /^[A-Z]{2}$/.test(process.env.WATCHMODE_REGION || '') ? process.env.WATCHMODE_REGION : 'US',
  },
  maxReviewSeconds: 180,
  maxVideoBytes: 150 * 1024 * 1024,
  schedulerIntervalMs: Number(process.env.SCHEDULER_INTERVAL_MS) || 15 * 60 * 1000,
};

module.exports = config;
module.exports.loadJwtSecret = loadJwtSecret;
module.exports.isPlaceholder = isPlaceholder;
