// Sends the timed notifications: deadline warnings, missing-review reminders,
// and movie night reminders the day before and an hour before (Party Mode
// times and each member's own Solo Mode watch date). Each one is sent once per session
// (and per person where it applies), tracked in sent_reminders.
const db = require('../database');
const notificationService = require('./notificationService');
const { logError } = require('./safeLog');

const HOUR = 60 * 60 * 1000;

async function markSent(sessionId, kind, userId = 0) {
  const result = await db.runAsync(
    'INSERT OR IGNORE INTO sent_reminders (session_id, kind, user_id) VALUES (?, ?, ?)',
    [sessionId, kind, userId]
  );
  return result.changes > 0; // false when it was already sent
}

async function runOnce(now = new Date()) {
  // Watchmode's free plan allows keeping its data for 30 days at most
  await require('./watchmodeService').prune().catch(() => {});
  const sessions = await db.allAsync(
    `SELECT ms.*, s.movie_title
       FROM movie_sessions ms
       LEFT JOIN movie_suggestions s ON s.id = ms.selected_movie_id
      WHERE ms.status IN ('voting', 'watching')`
  );

  for (const session of sessions) {
    const title = session.movie_title || 'the movie';

    if (session.deadline_date) {
      const msLeft = new Date(session.deadline_date).getTime() - now.getTime();

      // One warning to the group when 24 hours or less are left
      if (msLeft > 0 && msLeft <= 24 * HOUR && (await markSent(session.id, 'deadline_24h'))) {
        await notificationService.notifyDeadlineWarning(
          session.id, session.group_id, title, Math.max(1, Math.round(msLeft / HOUR))
        );
      }

      // Nudge each member without a review once, in the last 48 hours
      if (session.status === 'watching' && msLeft > 0 && msLeft <= 48 * HOUR) {
        const missing = await db.allAsync(
          `SELECT gm.user_id FROM group_members gm
            WHERE gm.group_id = ?
              AND NOT EXISTS (SELECT 1 FROM video_reviews vr
                               WHERE vr.session_id = ? AND vr.user_id = gm.user_id)`,
          [session.group_id, session.id]
        );
        for (const { user_id: userId } of missing) {
          if (await markSent(session.id, 'missing_review', userId)) {
            await notificationService.notifyMissingReview(userId, session.id, session.group_id, title);
          }
        }
      }
    }

    // Party Mode: remind the club the day before and an hour before the chosen time
    if (session.watch_model === 'party' && session.scheduled_watch_time) {
      const msUntil = new Date(session.scheduled_watch_time).getTime() - now.getTime();
      const when = msUntil > 0 && msUntil <= HOUR ? 'hour' : msUntil > HOUR && msUntil <= 24 * HOUR ? 'day' : null;
      if (when && (await markSent(session.id, when === 'hour' ? 'watch_time_1h' : 'watch_time_24h'))) {
        const members = await notificationService.getGroupMembers(session.group_id);
        await notificationService.notifyMovieNightReminder(members, session.id, session.group_id, title, when, true);
      }
    }

    // Solo Mode: remind each member the day before and an hour before their own watch date,
    // unless they've already watched it
    if (session.watch_model !== 'party' && session.status === 'watching') {
      const plans = await db.allAsync(
        `SELECT user_id, personal_watch_date FROM user_watch_status
          WHERE session_id = ? AND personal_watch_date IS NOT NULL AND COALESCE(has_watched, 0) = 0`,
        [session.id]
      );
      for (const plan of plans) {
        const msUntil = new Date(plan.personal_watch_date).getTime() - now.getTime();
        const when = msUntil > 0 && msUntil <= HOUR ? 'hour' : msUntil > HOUR && msUntil <= 24 * HOUR ? 'day' : null;
        if (when && (await markSent(session.id, when === 'hour' ? 'my_date_1h' : 'my_date_24h', plan.user_id))) {
          await notificationService.notifyMovieNightReminder([plan.user_id], session.id, session.group_id, title, when, false);
        }
      }
    }
  }
}

function start(intervalMs) {
  const tick = () => runOnce().catch(err => logError('Scheduler', err));
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return timer;
}

module.exports = { runOnce, start };
