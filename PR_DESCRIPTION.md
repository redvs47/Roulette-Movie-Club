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
- **Profile extras and sign-up:** after sign-up, a few skippable questions (favorite movie and director of
  all time, up to 3 favorite genres, genres to avoid as a heads-up only, a photo or movie avatar, Letterboxd
  import), then a Quick Tour. Usernames show everywhere unless a member chooses their own name in Profile.
  Top 4, stats, taste match, badges, watchlist and a Year in Review card that follows the member's theme.
- **Movie night extras:** themed months, a trailer button, a club share card after a night (in the club's
  design), Predict the Score, Hot Take polls, Press Play Together (a synced 10-second countdown), Guest Pass
  (one night without joining), Rewatch Night (once a year), Club Hall of Fame and Pick History. The discussion
  opens after a member has watched the movie and sent their video review.
- **Leaving and safety:** Leave Club with a confirm step (a leader hands over first), leader tools to remove
  posts and members, report and block, and Privacy & Safety in Profile: who sees your profile, blocked
  people, change password, sign out everywhere, Download My Data and Delete Account.
- **Accessibility:** captions on video reviews made on the server with whisper.cpp (no outside service),
  editable by the reviewer; every screen tested at twice the text size; WCAG AA contrast on all four themes;
  44 pt / 48 dp tap targets; screen reader labels; Reduce Motion; an easy-to-read font (Atkinson Hyperlegible).
- **Spanish:** both apps follow the device language, with a choice in Settings. One shared dictionary in
  `i18n/es.json`; TMDB details come back in Spanish where TMDB has them.
- **Send Feedback:** a bug or an idea with an optional screenshot, stored on the server; the owner reads it,
  and acts on reports, in a website Inbox (people listed in `ADMIN_USER_IDS`).
- **Launch-readiness:** uploads are checked by content and phone location data is wiped from videos and
  pictures; logs never include keys or tokens; Privacy Policy and Terms at `/privacy` and `/terms`, agreed to
  at sign-up; https only in production; `npm run backup`; Android allows plain http only in debug builds.
  `APP_STORE.md` has the App Privacy answers.
- **Docker:** `Dockerfile` and `docker-compose.yml` run the API, the website and captions in one container
  on x86_64, with the database and uploads in `./data`, settings from `.env`, a health check and automatic
  restarts. The README has the steps for an Ubuntu server behind Nginx Proxy Manager.
- **Reviews in the chat:** each member's review is a video or a voice recording, and it is their first message in
  the movie night's chat, shown as a bubble that plays where it is, with captions. You record it inside the chat. Until
  you've watched (an I Watched It button) and sent your review, the chat is blurred, and the server sends no messages.
  Browser voice recordings in WebM or Ogg are turned into M4A when ffmpeg is installed, so iPhones can play them.
  Recording a voice review on the phone needs a recording package that isn't added yet.
- **Invites:** only the club leader gets the invite link and QR code to add people. Any member can make a Guest Pass.
- **History:** the parallel `claude/finish-app-rXfU6` front-end work was merged first. The
  old `backend/.env` and TMDB values were removed from both branches' history
  (force-pushed); `main` was not touched.

## What was tested

- `backend`: `npm test` passes, 81 of 81 (node:test, throwaway database): security and access checks,
  every core flow, guest passes, leaving and moderation, account deletion, uploads that aren't videos,
  location wiping, log redaction, import limits, the owner's report tools, the policy pages and https only.
- `frontend`: `npm test` passes, 36 of 36; `CI=true npm run build` compiles with no warnings.
- `mobile` (Flutter 3.38.7): `flutter analyze` finds no issues; `flutter test` passes, 101 of 101, including
  Spanish, every main screen at twice the text size in English and Spanish, and Flutter's tap target, label and
  contrast guidelines on five screens in all four themes.
- Docker: the image without captions was built and run on the build machine; it reported healthy, served the
  website, the API and the policy pages, sent plain http to https, and made a backup.

## Not tested yet

- Nobody has clicked through the web app in a browser, so the web themes are checked by build
  and tests only.
- The Flutter app has not been run on a phone. Android and iOS builds were not made: the
  build machine couldn't reach Google's Android SDK download, and iOS needs a Mac with Xcode.
- Invite links have not been opened in real message apps, so the preview cards are untested there.
- No real TMDB calls: a new key or read access token is needed in `backend/.env`.
- Push notifications are not included (in-app only).
- The captions part of the Docker image (whisper.cpp and ffmpeg) was not built here, because the build
  machine can't download Debian packages; it builds on the server. Captions have not been run on real videos.
- Nothing has been deployed.

Anyone with an older clone of this branch should re-clone it, because its history was
rewritten.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
