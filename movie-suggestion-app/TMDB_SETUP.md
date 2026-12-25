# Setting up TMDB

Movie search, posters, cast, crew and "where to watch" come from
[The Movie Database (TMDB)](https://www.themoviedb.org/). It's free for personal use.

1. Create an account at themoviedb.org and open **Settings > API**.
2. Request an API key (choose "Developer" and describe a personal project).
3. Copy either value into `backend/.env`:

```bash
# Preferred: the long "API Read Access Token" (starts with eyJ)
TMDB_READ_ACCESS_TOKEN=paste-it-here
# Or the shorter "API Key"
TMDB_API_KEY=paste-it-here
```

4. Restart the backend. `GET /api/health` shows `"tmdbConfigured": true` when it's read.

If neither is set, the app still runs, but movie search shows a message saying TMDB
isn't configured.

Never commit `.env`. If a key ever ends up in git, regenerate it on TMDB's API page.

This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming
availability data comes from JustWatch through TMDB.
