const config = require('./config');
const db = require('./database');
const { createApp } = require('./app');
const scheduler = require('./services/scheduler');

// Fails fast with setup instructions if JWT_SECRET is missing or unsafe
config.loadJwtSecret();

db.ready.then(() => {
  const app = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Roulette Movie Club API on http://localhost:${config.port}`);
    if (!require('./services/tmdbService').isConfigured()) {
      console.warn('TMDB is not configured: movie search will not work until you add a key to backend/.env');
    }
  });
  scheduler.start(config.schedulerIntervalMs);
});
