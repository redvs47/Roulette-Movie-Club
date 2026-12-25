# Reel Society: mobile app (Flutter)

iOS and Android app with the same flow and dark theme as the web app.

## Run it

Needs Flutter 3.32 or newer.

```bash
cd movie-suggestion-app/mobile
flutter pub get
flutter run                                    # emulator or simulator
flutter run --dart-define=API_URL=http://192.168.1.50:3001   # a real phone
```

The app talks to the backend at `http://10.0.2.2:3001` on the Android emulator and
`http://localhost:3001` on the iOS simulator. On a real phone, pass your computer's
LAN address with `--dart-define=API_URL=...`, and set `PUBLIC_API_URL` in
`backend/.env` to the same address so videos and calendar links work.

## Demo with sample data

`--dart-define=DEMO=true` runs the app on a pretend server in memory
(`lib/demo/demo_backend.dart`): no backend, no TMDB key, already signed in as a sample
user, and a strip at the top says it is a demo. The clubs, people and movies are made up,
and so are the posters in `demo/posters/` (`make_posters.py` draws them). Nothing is saved.

```bash
flutter run -d chrome --dart-define=DEMO=true
# or a web build to host anywhere:
flutter build web --release --dart-define=DEMO=true --no-web-resources-cdn
cp demo/posters/*.jpg build/web/posters/   # mkdir build/web/posters first
```

## Tests

```bash
flutter test
```

`test/session_logic_test.dart` covers the flow logic (one test per mobile bug from the
handoff), and `test/api_service_test.dart` checks the exact requests sent to the API.

## Where things are

- `lib/theme/app_theme.dart`: colors, spacing and corners (same values as `frontend/src/index.css`)
- `lib/services/api_service.dart`: every API call
- `lib/util/session_logic.dart`: pure helpers shared by the screens and tests
- `lib/screens/`: sign-in, clubs, movie night, notifications
- `lib/widgets/`: reveal animation, TMDB search, voting, review recorder, chat and more

## Invite links

`reelsociety://join/CODE` opens the app and sends a join request. The scheme is set
up in `android/app/src/main/AndroidManifest.xml` and `ios/Runner/Info.plist`.
