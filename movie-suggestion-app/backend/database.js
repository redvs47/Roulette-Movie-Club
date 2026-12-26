const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const config = require('./config');

const dbFile = config.dbPath || path.join(__dirname, 'movie_app.db');
const db = new sqlite3.Database(dbFile);

// ---------- promise helpers ----------
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

// Runs fn inside BEGIN/COMMIT, one transaction at a time.
let txQueue = Promise.resolve();
function transaction(fn) {
  const next = txQueue.then(async () => {
    await run('BEGIN IMMEDIATE');
    try {
      const result = await fn();
      await run('COMMIT');
      return result;
    } catch (err) {
      await run('ROLLBACK').catch(() => {});
      throw err;
    }
  });
  txQueue = next.catch(() => {});
  return next;
}

// ---------- schema ----------
const TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_by INTEGER NOT NULL,
    invite_code TEXT UNIQUE,
    default_watch_model TEXT DEFAULT 'solo',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS group_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(group_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS pending_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS movie_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    status TEXT DEFAULT 'collecting_suggestions',
    selected_movie_id INTEGER,
    watch_date TEXT,
    watch_model TEXT DEFAULT 'solo',
    deadline_duration INTEGER DEFAULT 7,
    deadline_date TEXT,
    scheduled_watch_time TEXT,
    chat_unlocked INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS movie_suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    movie_title TEXT NOT NULL,
    tmdb_id INTEGER,
    poster_path TEXT,
    release_year TEXT,
    vote_average REAL,
    overview TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS video_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    video_path TEXT NOT NULL,
    duration_seconds REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    message_type TEXT NOT NULL,
    content TEXT,
    video_path TEXT,
    is_review INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS user_watch_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    has_watched INTEGER DEFAULT 0,
    personal_watch_date TEXT,
    marked_at DATETIME,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(session_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS time_vote_slots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    proposed_time TEXT NOT NULL,
    vote_count INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS time_votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slot_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (slot_id) REFERENCES time_vote_slots(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(slot_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    session_id INTEGER,
    group_id INTEGER,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS notification_preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    notification_type TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, notification_type)
  )`,
  `CREATE TABLE IF NOT EXISTS group_mutes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    group_id INTEGER NOT NULL,
    muted INTEGER DEFAULT 1,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
    UNIQUE(user_id, group_id)
  )`,
  // Remembers which timed reminders the scheduler already sent
  `CREATE TABLE IF NOT EXISTS sent_reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    user_id INTEGER NOT NULL DEFAULT 0,
    sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(session_id, kind, user_id)
  )`,
  // Watchmode answers, kept for a while so the free plan's monthly credits last.
  // Its terms allow keeping this data for up to 30 days on the free plan.
  `CREATE TABLE IF NOT EXISTS watchmode_cache (
    cache_key TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  )`,
  // Star rating (1 to 5) and written review each member gives the movie they watched
  `CREATE TABLE IF NOT EXISTS movie_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
    review TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(session_id, user_id)
  )`,
  // Your four favorite movies, pinned to the top of your profile
  `CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER NOT NULL,
    slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 4),
    tmdb_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    poster_path TEXT,
    release_year TEXT,
    PRIMARY KEY (user_id, slot),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  // Movies you want to see, ready to suggest in any club
  `CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    tmdb_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    poster_path TEXT,
    release_year TEXT,
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, tmdb_id)
  )`,
  // Your own film history imported from Letterboxd. It only shows on your
  // profile; it never stops anyone suggesting or spinning a movie.
  `CREATE TABLE IF NOT EXISTS personal_films (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    title_key TEXT NOT NULL,
    year TEXT,
    rating REAL,
    watched_on TEXT,
    seen INTEGER DEFAULT 0,
    on_watchlist INTEGER DEFAULT 0,
    source TEXT DEFAULT 'letterboxd',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, title_key, year)
  )`,
  // People a member has blocked: their posts are hidden from the member
  `CREATE TABLE IF NOT EXISTS user_blocks (
    blocker_id INTEGER NOT NULL,
    blocked_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (blocker_id, blocked_id),
    FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  // Reports of posts or people, for the club leader and the server owner to act on
  `CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    target_id INTEGER NOT NULL,
    target_user_id INTEGER,
    group_id INTEGER,
    reason TEXT,
    status TEXT DEFAULT 'open',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  // Bug reports and ideas sent from the app, for the server owner
  `CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    screenshot TEXT,
    app_version TEXT,
    device TEXT,
    status TEXT DEFAULT 'new',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  // A friend invited to one movie night without joining the club
  `CREATE TABLE IF NOT EXISTS guest_passes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    code TEXT UNIQUE NOT NULL,
    created_by INTEGER NOT NULL,
    used_by INTEGER,
    expires_at TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS session_guests (
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    invited_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id, user_id),
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  // Guesses at the club's average rating, made before watching
  `CREATE TABLE IF NOT EXISTS score_predictions (
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    guess REAL NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id, user_id),
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  // One quick poll per movie night, next to the discussion
  `CREATE TABLE IF NOT EXISTS hot_takes (
    session_id INTEGER PRIMARY KEY,
    question TEXT NOT NULL,
    option_a TEXT NOT NULL,
    option_b TEXT NOT NULL,
    created_by INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS hot_take_votes (
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    choice TEXT NOT NULL CHECK (choice IN ('a', 'b')),
    PRIMARY KEY (session_id, user_id),
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  // One veto per member per movie night: the vetoed movie leaves the wheel and it spins again
  `CREATE TABLE IF NOT EXISTS session_vetoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    suggestion_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES movie_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(session_id, user_id)
  )`,
];

// Columns added after the first release, for databases created earlier
const COLUMN_MIGRATIONS = [
  `ALTER TABLE groups ADD COLUMN invite_code TEXT`,
  `ALTER TABLE groups ADD COLUMN default_watch_model TEXT DEFAULT 'solo'`,
  `ALTER TABLE movie_sessions ADD COLUMN watch_model TEXT DEFAULT 'solo'`,
  `ALTER TABLE movie_sessions ADD COLUMN deadline_duration INTEGER DEFAULT 7`,
  `ALTER TABLE movie_sessions ADD COLUMN deadline_date TEXT`,
  `ALTER TABLE movie_sessions ADD COLUMN scheduled_watch_time TEXT`,
  `ALTER TABLE movie_sessions ADD COLUMN chat_unlocked INTEGER DEFAULT 0`,
  `ALTER TABLE movie_suggestions ADD COLUMN tmdb_id INTEGER`,
  `ALTER TABLE movie_suggestions ADD COLUMN poster_path TEXT`,
  `ALTER TABLE movie_suggestions ADD COLUMN release_year TEXT`,
  `ALTER TABLE movie_suggestions ADD COLUMN vote_average REAL`,
  `ALTER TABLE movie_suggestions ADD COLUMN overview TEXT`,
  `ALTER TABLE video_reviews ADD COLUMN duration_seconds REAL`,
  `ALTER TABLE groups ADD COLUMN club_layout TEXT DEFAULT 'poster'`,
  `ALTER TABLE groups ADD COLUMN theme_kind TEXT`,
  `ALTER TABLE groups ADD COLUMN theme_value TEXT`,
  `ALTER TABLE groups ADD COLUMN theme_label TEXT`,
  `ALTER TABLE groups ADD COLUMN theme_until TEXT`,
  `ALTER TABLE movie_suggestions ADD COLUMN genre_ids TEXT`,
  `ALTER TABLE movie_suggestions ADD COLUMN director_id INTEGER`,
  `ALTER TABLE movie_suggestions ADD COLUMN director_name TEXT`,
  `ALTER TABLE movie_sessions ADD COLUMN theme_label TEXT`,
  `ALTER TABLE users ADD COLUMN real_name TEXT`,
  `ALTER TABLE users ADD COLUMN show_real_name INTEGER DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN fav_movie_tmdb_id INTEGER`,
  `ALTER TABLE users ADD COLUMN fav_movie_title TEXT`,
  `ALTER TABLE users ADD COLUMN fav_movie_poster TEXT`,
  `ALTER TABLE users ADD COLUMN fav_movie_year TEXT`,
  `ALTER TABLE users ADD COLUMN fav_director_id INTEGER`,
  `ALTER TABLE users ADD COLUMN fav_director_name TEXT`,
  `ALTER TABLE users ADD COLUMN fav_genres TEXT`,
  `ALTER TABLE users ADD COLUMN avoid_genres TEXT`,
  `ALTER TABLE users ADD COLUMN avatar_kind TEXT`,
  `ALTER TABLE users ADD COLUMN avatar_value TEXT`,
  `ALTER TABLE movie_sessions ADD COLUMN is_rewatch INTEGER DEFAULT 0`,
  `ALTER TABLE movie_sessions ADD COLUMN play_at TEXT`,
  `ALTER TABLE movie_sessions ADD COLUMN play_by INTEGER`,
  `ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN profile_visibility TEXT DEFAULT 'club'`,
  `ALTER TABLE users ADD COLUMN deleted_at TEXT`,
  `ALTER TABLE video_reviews ADD COLUMN captions TEXT`,
  `ALTER TABLE video_reviews ADD COLUMN captions_status TEXT DEFAULT 'none'`,
  // A review is a video or a voice recording
  `ALTER TABLE video_reviews ADD COLUMN kind TEXT DEFAULT 'video'`,
];

// Data fixes for databases written by the old status logic
const DATA_MIGRATIONS = [
  // Old code set the whole session to "reviewed" after the first review
  `UPDATE movie_sessions SET status = 'watching' WHERE status = 'reviewed'`,
  // Old code left sessions at "movie_selected" forever
  `UPDATE movie_sessions SET status = 'voting'
     WHERE status = 'movie_selected' AND watch_model = 'party' AND scheduled_watch_time IS NULL`,
  `UPDATE movie_sessions SET status = 'watching' WHERE status = 'movie_selected'`,
  // Recount votes inflated by repeat voting
  `UPDATE time_vote_slots SET vote_count =
     (SELECT COUNT(*) FROM time_votes WHERE time_votes.slot_id = time_vote_slots.id)`,
];

// Unique indexes; each is skipped with a warning if old data has duplicates
const INDEXES = [
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_one_open
     ON pending_members(group_id, user_id) WHERE status = 'pending'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_one_suggestion_per_user
     ON movie_suggestions(session_id, user_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_one_review_per_user
     ON video_reviews(session_id, user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_session ON chat_messages(session_id, created_at)`,
];

async function init() {
  await run('PRAGMA foreign_keys = ON');
  for (const sql of TABLES) await run(sql);
  for (const sql of COLUMN_MIGRATIONS) {
    await run(sql).catch(err => {
      if (!/duplicate column name/.test(err.message)) console.error('Migration error:', err.message);
    });
  }
  for (const sql of DATA_MIGRATIONS) await run(sql);
  for (const sql of INDEXES) {
    await run(sql).catch(err => console.warn('Index skipped:', err.message));
  }
}

const ready = init();
ready.catch(err => {
  console.error('Database setup failed:', err && err.message);
  process.exitCode = 1;
});

// The raw sqlite3 handle stays the export so callback-style code keeps working;
// promise helpers get their own names so they don't replace db.run/get/all.
module.exports = db;
module.exports.runAsync = run;
module.exports.getAsync = get;
module.exports.allAsync = all;
module.exports.transaction = transaction;
module.exports.ready = ready;
module.exports.file = dbFile;
