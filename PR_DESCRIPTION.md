# Roulette Movie Club: secure backend, working flow, new dark design

Before: anyone logged in could read any group's invite code, members' emails and
suggestions, and trigger its movie pick. Review videos were public. Solo Mode got stuck
after the pick, the web reviews section crashed, mobile couldn't join groups or suggest
movies, and the published JWT secret let anyone forge a login.

After: every group and session route checks membership (and leadership where needed),
videos and calendar feeds use signed links, and the whole flow works on web and mobile:
join, suggest, spin with a reveal, Solo or Party Mode, watched board, 3-minute video
reviews that unlock the chat, notifications, calendar export and leader controls. Both
apps share one dark theme in Ruber+ blue.

## How

- **Backend:** routes moved to `backend/app.js` with shared member/leader checks and
  async helpers; `server.js` only starts the app and the reminder scheduler. Statuses now
  go `collecting_suggestions` → `voting` (Party) → `watching` → `closed`. Old databases
  are migrated on start. `backend/.env` is no longer tracked; `.env.example` has
  placeholders for the TMDB key and read access token.
- **Web:** rebuilt components on CSS variables in `index.css`; flow logic lives in
  `src/lib/session.js` with unit tests.
- **Mobile:** rebuilt screens on `lib/theme/app_theme.dart`; API calls in one service
  with request-shape tests; invite links via `rouletteclub://join/CODE`.
- **Merged** the parallel `claude/finish-app-rXfU6` branch's front-end work first, then
  rewrote the front ends on top of it.

## Tests

- `backend`: `npm test` (node:test, throwaway database): security checks plus one test
  per core-flow bug.
- `frontend`: `npm test` for the flow helpers.
- `mobile`: `flutter test` for flow helpers and API request shapes.

## Not done here

- TMDB calls need a new key (the old one was in git history and should be regenerated).
- Old `.env` values are still in git history.
- Push notifications (in-app only for now).
