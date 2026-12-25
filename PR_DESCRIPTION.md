# Roulette Movie Club: secure backend, working flow, new dark design

Before: anyone logged in could read any group's invite code, members' emails and
suggestions, and trigger its movie pick. Review videos were public. Solo Mode got stuck
after the pick, the web reviews section crashed, mobile couldn't join groups or suggest
movies, and the published JWT secret let anyone forge a login.

After: every group and session route checks membership (and leadership where needed),
videos and calendar feeds use signed links, and the flow works end to end in the API
and web: join, suggest, spin with a reveal, Solo or Party Mode, watched board, 3-minute
video reviews that unlock the chat, notifications, calendar export and leader controls
(including a re-spin before the first review). The mobile app has the same flow. Both
apps share one dark theme in Ruber+ blue (#027ac3) and a layout inspired by music
streaming apps: a club library on the left (bottom tabs on phones), big color headers,
poster shelves ("Tonight in your clubs", "Recently watched together") and a bar that keeps
your current movie night one tap away.

## How

- **Backend:** routes moved to `backend/app.js` with shared member/leader checks;
  `server.js` starts the app and a reminder scheduler. Statuses go
  `collecting_suggestions` → `voting` (Party) → `watching` → `closed`. Old databases are
  migrated on start. `backend/.env` is no longer tracked; `.env.example` has placeholders
  for the TMDB key and read access token, and the server refuses a weak `JWT_SECRET`.
- **Party Mode:** any member adds time slots; only the leader locks in the winner.
- **Re-spin:** leader only, picks from the other suggestions, resets watch dates and
  "watched" marks, and is blocked once any review is posted.
- **Home view:** `GET /api/home` returns your running movie nights and recent picks, only
  from clubs you're in. Web and mobile build the home shelves and the now-watching bar from it.
- **Web:** components rebuilt on CSS variables in `index.css`; the shell (`Layout.js`) has
  the club library sidebar and the now-watching bar, and collapses to a top bar under 900px.
  Flow logic in `src/lib/session.js` with unit tests.
- **Mobile:** screens rebuilt on `lib/theme/app_theme.dart`; the home screen has Home, Clubs
  and Alerts tabs, club art tiles, poster shelves and a now-watching bar; API calls in one service with
  request-shape tests; invite links via `rouletteclub://join/CODE`.
- **History:** the parallel `claude/finish-app-rXfU6` front-end work was merged first. The
  old `backend/.env` and TMDB values were removed from both branches' history
  (force-pushed); `main` was not touched.

## What was tested

- `backend`: `npm test` passes, 31 of 31 (node:test, throwaway database): security checks,
  one test per core-flow bug, member time slots and the leader re-spin.
- `frontend`: `npm test` passes, 20 of 20; `CI=true npm run build` compiles with no warnings.

## Not tested yet

- Nobody has clicked through the web app in a browser.
- The Flutter app has not been built or run; `flutter test` has not been run.
- No real TMDB calls: a new key or read access token is needed in `backend/.env`.
- Push notifications are not included (in-app only).

Anyone with an older clone of this branch should re-clone it, because its history was
rewritten.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
