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
apps offer four themes on a Settings page: Marquee (gold or Ruber+ blue, the default) and
Program (light or dark). The home screen leads with your current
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
- **Themes:** Marquee has tall capital headlines (Big Shoulders Display), a row of lights over the
  movie night and rounded buttons; Program has serif headlines (Fraunces), thin rules in place of
  filled cards and square ink buttons. The web switches CSS variable sets with `data-theme` and
  keeps the pick in localStorage (`src/lib/theme.js`); the phone has `ReelPalette` and a
  `ThemeController` that keeps the pick and rebuilds the app. Both have a new Settings page with
  the theme picker, notification settings (moved there) and log out. The fonts ship as files
  under the SIL Open Font License; no new packages.
- **Web:** components rebuilt on CSS variables in `index.css`; a top nav sits over a
  full-width banner on the home and movie night pages.
  Flow logic in `src/lib/session.js` with unit tests.
- **Mobile:** screens rebuilt on `lib/theme/app_theme.dart`; the home screen has Home, Clubs
  and Alerts tabs, the movie night banner and poster rows; API calls in one service with
  request-shape tests; invite links via `reelsociety://join/CODE`. A demo mode
  (`--dart-define=DEMO=true`) runs it on made-up sample data and posters with no backend.
- **Invites:** links only, like Discord, with no code to read or type. Each club's Invite friends
  button opens a sheet with a QR code, the link with Copy, and one-tap Text (Messages on iPhone,
  Google Messages on Android), WhatsApp, Messenger and More (the share menu). Leaders can reset
  the link, which turns the old one off. The link, `PUBLIC_API_URL/join/TOKEN` with a 10-character
  random token, is a small page with Open Graph tags, so message apps show a Reel Society preview
  card, and it sends people on to a join screen that shows the club before they ask to join.
  Join a club takes a pasted link. Clubs made before this keep their old 8-character code as the
  token. New packages: `qrcode` (web), `qr_flutter` and `share_plus` (phone).
- **Where to Watch:** with `WATCHMODE_API_KEY` set, the server gets streaming services from Watchmode
  by TMDB id (key stays on the server), caches answers in a `watchmode_cache` table (id 30 days,
  services a day) and both apps list them by kind with links and a Watchmode credit. Without the key
  it falls back to TMDB's list. The demo shows made-up services.
- **About:** an About page (web) and screen (phone, from Settings) with TMDB's approved logo from its
  logos page and the notice "This product uses the TMDB API but is not endorsed or certified by TMDB."
- **Videos:** the phone's chat video button offers Record a Video or Choose from Library, and both
  screens say plainly when there is no camera (as in the iOS Simulator).
- **Club page:** each club has its own page in one of two designs, Poster Header or Ticket Stubs. The creator picks
  one when making the club, and the leader can change it later. Shows the next movie night with a countdown and the
  Party Mode time vote, past picks with stars and reviews, and the club's year.
- **Vetoes and no repeats:** each member gets one veto per movie night, which spins the wheel again without that
  movie. A club can't suggest or spin a movie it has already watched.
- **Reminders:** the day before and an hour before a movie night (Party Mode time, or each member's own Solo Mode date).
- **Cloud iPhone builds:** `codemagic.yaml` builds a signed release and uploads it to TestFlight; setup steps are in
  `movie-suggestion-app/mobile/README.md`.
- **Profile and ratings:** tabs are Home, Clubs, Alerts and Profile on the phone and the website. After a movie night,
  each member gives 1 to 5 stars and an optional written review. Profile lists every movie you've watched with your
  rating and review (tap one for a pop-up with the full review), plus your Year in Review and each club's year.
- **Watch mode descriptions:** Solo Mode and Party Mode each show a one-sentence description wherever a
  leader picks a mode, and members see the current mode's description on the movie night and invite pages.
- **Phone login:** the login token is kept in the iPhone Keychain (Android: encrypted storage) with
  `flutter_secure_storage`, on this device only; tokens saved by older versions move there on first launch.
- **Security pass:** bcrypt 6, sqlite3 6 and multer 2 clear the server's critical and high
  advisories (Node 20.17+ now required); react-router-dom 7.18 fixes the web's open-redirect
  advisories; invite tokens use `crypto.randomInt`; passwords over 72 bytes are refused (bcrypt
  ignores the rest); `TRUST_PROXY` for rate limits behind a proxy; `X-Frame-Options` and
  `Referrer-Policy` headers; `package-lock.json` files are now committed. A scan of the whole
  history found no keys or secrets.
- **iOS:** bundle id `club.reelsociety.app`, Podfile platform 13.0, app name and permission texts.
  `mobile/README.md` has the steps to open and run it in Xcode.
- **History:** the parallel `claude/finish-app-rXfU6` front-end work was merged first. The
  old `backend/.env` and TMDB values were removed from both branches' history
  (force-pushed); `main` was not touched.

## What was tested

- `backend`: `npm test` passes, 52 of 52 (node:test, throwaway database): security checks,
  one test per core-flow bug, member time slots, the leader re-spin and invites (club preview,
  link tokens, resetting the link, old codes still working, the link-preview page escaping club
  names), the password length limit and the security headers. `npm audit --omit=dev`: one high
  advisory left, in `tar`, which sqlite3 uses only to unpack its own prebuilt file at install time.
- `frontend`: `npm test` passes, 26 of 26; `CI=true npm run build` compiles with no warnings.
- `mobile` (Flutter 3.50.4): `flutter analyze` finds no errors or warnings (only notices that
  `package:flutter/material.dart` is deprecated in favor of `material_ui`); `flutter test` passes,
  53 of 53 on Flutter 3.38.7 (where `flutter analyze` finds no issues at all), including contrast checks for every theme; the demo build compiles with `flutter build web`,
  and home, clubs and Settings render in all four themes in widget-test screenshots.

## Not tested yet

- Nobody has clicked through the web app in a browser, so the web themes are checked by build
  and tests only.
- The Flutter app has not been run on a phone. Android and iOS builds were not made: the
  build machine couldn't reach Google's Android SDK download, and iOS needs a Mac with Xcode.
- Invite links have not been opened in real message apps, so the preview cards are untested there.
- No real TMDB calls: a new key or read access token is needed in `backend/.env`.
- Push notifications are not included (in-app only).

Anyone with an older clone of this branch should re-clone it, because its history was
rewritten.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
