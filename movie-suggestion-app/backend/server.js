const config = require('./config');
const db = require('./database');
const { createApp } = require('./app');
const scheduler = require('./services/scheduler');

// Fails fast with setup instructions if JWT_SECRET is missing or unsafe
config.loadJwtSecret();

db.ready.then(() => {
  const app = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Reel Society API on http://localhost:${config.port}`);
    if (config.nodeEnv === 'production') {
      for (const [name, url] of [['APP_URL', config.appUrl], ['PUBLIC_API_URL', config.publicApiUrl]]) {
        if (!/^https:\/\//.test(url)) console.warn(`${name} should be an https address in production (it is ${url})`);
      }
    }
    if (!require('./services/tmdbService').isConfigured()) {
      console.warn('TMDB is not configured: movie search will not work until you add a key to backend/.env');
    }
  });
  scheduler.start(config.schedulerIntervalMs);
});
