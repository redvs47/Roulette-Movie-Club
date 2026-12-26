// Backs up Reel Society while it runs:
//  - a full copy of the database, made safely with SQLite's VACUUM INTO, one file per run;
//  - a mirror of the uploaded videos and pictures (only new files are copied).
// Database copies older than BACKUP_KEEP_DAYS (30) are deleted, as the Privacy Policy says.
//   npm run backup                 (on the server)
//   docker compose exec server npm run backup   (in Docker)
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');
const config = require('../config');

const dbFile = config.dbPath || path.join(__dirname, '../movie_app.db');
const uploadDir = config.uploadDir || path.join(__dirname, '../../uploads/videos');
const backupDir = process.env.BACKUP_DIR || path.join(__dirname, '../../backups');
const keepDays = Number(process.env.BACKUP_KEEP_DAYS) || 30;

function mirror(from, to) {
  if (!fs.existsSync(from)) return { copied: 0, removed: 0 };
  fs.mkdirSync(to, { recursive: true });
  let copied = 0;
  let removed = 0;
  const here = new Set(fs.readdirSync(from));
  for (const name of here) {
    const a = path.join(from, name);
    const b = path.join(to, name);
    const st = fs.statSync(a);
    if (st.isDirectory()) {
      const r = mirror(a, b);
      copied += r.copied;
      removed += r.removed;
    } else if (!fs.existsSync(b) || fs.statSync(b).size !== st.size) {
      fs.copyFileSync(a, b);
      copied++;
    }
  }
  // Files deleted in the app are deleted from the mirror too
  for (const name of fs.readdirSync(to)) {
    if (!here.has(name)) {
      fs.rmSync(path.join(to, name), { recursive: true, force: true });
      removed++;
    }
  }
  return { copied, removed };
}

async function main() {
  fs.mkdirSync(path.join(backupDir, 'database'), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const out = path.join(backupDir, 'database', `reel-society-${stamp}.db`);
  await new Promise((resolve, reject) => {
    const db = new sqlite3.Database(dbFile, sqlite3.OPEN_READONLY, err => {
      if (err) return reject(err);
      db.run('VACUUM INTO ?', [out], e => db.close(() => (e ? reject(e) : resolve())));
    });
  });
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  let pruned = 0;
  for (const name of fs.readdirSync(path.join(backupDir, 'database'))) {
    const f = path.join(backupDir, 'database', name);
    if (/^reel-society-.*\.db$/.test(name) && fs.statSync(f).mtimeMs < cutoff) {
      fs.rmSync(f);
      pruned++;
    }
  }
  const files = mirror(uploadDir, path.join(backupDir, 'uploads'));
  console.log(`Database saved to ${out}. Old copies removed: ${pruned}. Uploads: ${files.copied} copied, ${files.removed} removed.`);
}

main().catch(err => {
  console.error(`Backup failed: ${err.message}`);
  process.exit(1);
});
