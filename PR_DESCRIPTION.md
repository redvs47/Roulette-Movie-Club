# Reel Society (was Roulette Movie Club): secure backend, working flow, new design

Before: anyone logged in could read any group's invite code, members' emails and
suggestions, and trigger its movie pick. Review videos were public. Solo Mode got stuck
after the pick, the web reviews section crashed, mobile couldn't join groups or suggest
movies, and the published JWT secret let anyone forge a login.

After: every group and session route checks membership (and leadership where needed),
videos and calendar feeds use signed links, and the flow works end to end in the API
and web: join, suggest, spin with a reveal, Solo or Party Mode, watched board, 3-minute
video reviews that unlock the chat, notifications, calendar export and leader controls
(including a re-spin before the first review). The mobile app has the same flow. Both
apps share one dark theme in Ruber+ blue (#027ac3). The home screen leads with your current
movie night as a big banner (poster, status, and the spin or "open" button), with poster
rows under it: other movie nights, past picks and your clubs. The app is renamed Reel
Society, and invite links are now `reelsociety://join/CODE`. The new logo is a classic spoked
film reel in four deep colors, one per step (suggest, spin, watch, review), with film wound
inside the windows and a pointer on top, so it also reads as the wheel; it's the web favicon and the Android and iOS app icons.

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
  from clubs you're in. Web and mobile build the home banner and poster rows from it.
- **Web:** components rebuilt on CSS variables in `index.css`; a top nav sits over a
  full-width banner on the home and movie night pages.
  Flow logic in `src/lib/session.js` with unit tests.
- **Mobile:** screens rebuilt on `lib/theme/app_theme.dart`; the home screen has Home, Clubs
  and Alerts tabs, the movie night banner and poster rows; API calls in one service with
  request-shape tests; invite links via `reelsociety://join/CODE`. A demo mode
  (`--dart-define=DEMO=true`) runs it on made-up sample data and posters with no backend.
- **Invites:** each club has an Invite button that opens a sheet with the code (`A1B2-C3D4`),
  a QR code, and one-tap Text (Messages on iPhone, Google Messages on Android), WhatsApp,
  Messenger, Copy link and More (the share menu). Leaders can make a new code, which turns the
  old one off. The shared link, `PUBLIC_API_URL/join/CODE`, is a small page with Open Graph tags,
  so message apps show a Reel Society preview card, and it sends people on to a join screen that
  shows the club before they ask to join. Codes are accepted with dashes, spaces or as a whole
  link. New packages: `qrcode` (web), `qr_flutter` and `share_plus` (phone).
- **History:** the parallel `claude/finish-app-rXfU6` front-end work was merged first. The
  old `backend/.env` and TMDB values were removed from both branches' history
  (force-pushed); `main` was not touched.

## What was tested

- `backend`: `npm test` passes, 36 of 36 (node:test, throwaway database): security checks,
  one test per core-flow bug, member time slots, the leader re-spin and invites (club preview,
  new codes, the link-preview page escaping club names).
- `frontend`: `npm test` passes, 22 of 22; `CI=true npm run build` compiles with no warnings.
- `mobile` (Flutter 3.50.4): `flutter analyze` finds no errors or warnings (only notices that
  `package:flutter/material.dart` is deprecated in favor of `material_ui`); `flutter test` passes,
  35 of 35; the demo build compiles with `flutter build web`, and its home, movie night,
  suggestion, invite sheet, QR code and join screens render in widget-test screenshots.

## Not tested yet

- Nobody has clicked through the web app in a browser.
- The Flutter app has not been run on a phone. Android and iOS builds were not made: the
  build machine couldn't reach Google's Android SDK download, and iOS needs a Mac with Xcode.
- Invite links have not been opened in real message apps, so the preview cards are untested there.
- No real TMDB calls: a new key or read access token is needed in `backend/.env`.
- Push notifications are not included (in-app only).

Anyone with an older clone of this branch should re-clone it, because its history was
rewritten.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
