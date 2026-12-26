# Reel Society

A movie club for friends, on the web and on iOS and Android. Everyone suggests a
movie, a wheel picks one, the club watches it (on their own or together), and
each member posts a short video review. Posting your review unlocks everyone
else's reviews and the group chat.

## How it works

1. **Join a club** with an invite code or link. The leader approves new members.
2. **Suggest** one movie each, with TMDB search.
3. **Spin** once there are at least 2 suggestions. A reveal lands on the pick, then
   the details page shows cast, crew and where to stream it.
4. **Watch.** The leader chooses the mode:
   - **Solo Mode:** a 1, 2 or 3 week deadline; each member sets their own watch date.
   - **Party Mode:** any member adds times, everyone votes, and the leader locks in
     the time with the most votes.
5. **Tap "I've watched the movie"**. A board shows who has watched and reviewed.
6. **Post a video review** (3 minutes max). That unlocks the reviews and the chat.
7. **Chat** like a group text, with text and video. Reviews post into it automatically.

Also: 15 notification types with per-type settings and per-club mute, Add to Google
or Apple Calendar (or a .ics file), and leader controls to re-spin the movie (until
the first review is posted), extend the deadline or close the movie night.

## Stack

| Part | Tech | Folder |
|---|---|---|
| API | Node 18+, Express, SQLite, JWT, multer | `backend/` |
| Web | React 18 (Create React App), react-router, axios | `frontend/` |
| Mobile | Flutter 3.32+, provider, http | `mobile/` |

## Run it

### 1. Backend

```bash
cd movie-suggestion-app/backend
cp .env.example .env
# In .env: set JWT_SECRET (the command is in the file) and a TMDB key or token
npm install
npm start          # http://localhost:3001
```

The server won't start without a strong `JWT_SECRET`. Movie search needs a TMDB key;
see [TMDB_SETUP.md](TMDB_SETUP.md). Everything else works without one.

"Where to Watch" uses Watchmode when `WATCHMODE_API_KEY` is in `backend/.env`
(free key at https://api.watchmode.com; set `WATCHMODE_REGION` if you're not in the
US). Without it, the list comes from TMDB. The server caches Watchmode answers in the
database (a movie's id for 30 days, its services for a day) so the free plan's
2,500 monthly credits last; the free plan is for non-commercial use and the apps
credit Watchmode next to the list and on the About page.

### 2. Web

```bash
cd movie-suggestion-app/frontend
npm install
npm start          # http://localhost:3000, proxies to :3001
```

To point the web app at an API on another host, set `REACT_APP_API_URL`.

### 3. Mobile

```bash
cd movie-suggestion-app/mobile
flutter pub get
flutter run
```

On a real phone, run with `--dart-define=API_URL=http://<your computer's LAN IP>:3001`
and set `PUBLIC_API_URL` in `backend/.env` to the same address. See `mobile/README.md`.

## Tests

```bash
cd backend && npm test        # API: security checks and every core-flow fix
cd frontend && npm test       # web flow logic
cd mobile && flutter test     # mobile flow logic and request shapes
```

The backend tests use a throwaway database and need no running server or TMDB key.

## Security notes

- The phone app keeps the login token in the iPhone Keychain (Android: encrypted storage), on that device only.

- Every group and session route checks that you're a member; leader actions check
  that you lead the group.
- Review videos are served only through short-lived signed links, so the review lock
  can't be bypassed and videos aren't public.
- Calendar feeds for Apple Calendar use a signed link, because calendar apps can't
  send a login header.
- `backend/.env` is not tracked. Keep your secrets there.

## Design

One dark theme for both apps, built on Ruber+ blue (`#027ac3`). The values live in
`frontend/src/index.css` (CSS variables) and `mobile/lib/theme/app_theme.dart`.

| Token | Value |
|---|---|
| Background / surfaces | `#0b0b0e`, `#141418`, `#1e1e24`, `#2a2a32` |
| Text | `#f5f5f7`, secondary `#a7a7b0`, muted `#8a8a94` |
| Accent (buttons, white text 4.6:1) | `#027ac3`, pressed `#0369a8` |
| Accent text on dark (7:1) | `#4aa8e8` |
| Corners | 6, 12, 20 px, pill buttons |
| Spacing | 4, 8, 12, 16, 24, 32, 48 |

## API overview

All routes are under `/api` and need `Authorization: Bearer <token>` except register
and login.

- Auth: `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- Groups: `GET/POST /groups`, `GET /groups/:id`, `POST /groups/join/:code`,
  `GET /groups/:id/members`, `GET /groups/:id/pending`,
  `POST /groups/:id/pending/:pendingId/approve|deny`, `GET/POST /groups/:id/mute`
- Sessions: `POST /sessions`, `GET /sessions/:id`, `PUT /sessions/:id/watch-mode`,
  `GET /groups/:id/active-session`, `GET /groups/:id/sessions`
- Picking: `GET/POST /sessions/:id/suggestions`, `POST /sessions/:id/select-movie`,
  `POST /sessions/:id/respin` (leader, before any review)
- Watching: `GET /sessions/:id/watch-status`, `POST /sessions/:id/watch-date`,
  `POST /sessions/:id/mark-watched`
- Party Mode: `GET/POST /sessions/:id/vote-slots`, `POST /sessions/:id/vote`,
  `POST /sessions/:id/finalize-vote`
- Reviews and chat: `GET/POST /sessions/:id/reviews`, `GET/POST /sessions/:id/chat`
- Leader: `POST /sessions/:id/extend-deadline`, `POST /sessions/:id/close`
- Calendar: `GET /sessions/:id/calendar.ics`, `/calendar/google-url`, `/calendar/apple-url`
- Notifications: `GET /notifications`, `GET /notifications/unread-count`,
  `POST /notifications/:id/read`, `POST /notifications/read-all`,
  `GET/POST /notification-preferences`
- TMDB: `GET /tmdb/search?query=`, `GET /tmdb/movie/:id`, `GET /tmdb/movie/:id/providers` (Watchmode when its key is set, otherwise TMDB; says which in `source`)

Session status goes `collecting_suggestions` → `voting` (Party Mode only) →
`watching` → `closed`.

## Known limits

- Videos are stored on the server's disk (`uploads/videos`). Back that folder up.
- The 3-minute limit is read from the video file. Browser recordings that don't
  record their length fall back to the length the app reports.
- Notifications are in-app only (no push yet). The scheduler that sends deadline and
  watch-time reminders runs inside the API process every 15 minutes.
