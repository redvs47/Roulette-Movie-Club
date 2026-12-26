# Reel Society: mobile app (Flutter)

iOS and Android app with the same flow and themes as the web app. People pick Marquee
(gold or blue) or Program (light or dark) in Settings.

## Run it

Needs Flutter 3.38.4 or newer and, for iOS, Xcode 15 or newer.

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

## Run it in the iOS Simulator

```bash
cd movie-suggestion-app/mobile
flutter pub get
open -a Simulator                                   # starts an iPhone simulator
flutter devices                                     # shows its name, e.g. iPhone 15
flutter run -d "iPhone 15" --dart-define=DEMO=true  # sample data, no server needed
```

The first run installs the iOS add-ons with CocoaPods and takes a few minutes. If no
simulator appears, add one in Xcode > Settings > Platforms (iOS 17.2 comes with Xcode 15.2).
With the backend running on the same Mac, leave out `--dart-define=DEMO=true` and the app
talks to `http://localhost:3001`.

## Run it on an iPhone from Xcode

You need a Mac with Xcode 15 or newer, Flutter 3.38.4 or newer and CocoaPods
(`brew install cocoapods`). Tested to resolve and compile on Flutter 3.38.7 with the
iOS add-ons' Swift 5.9 code, which Xcode 15.2 builds.

```bash
cd movie-suggestion-app/mobile
flutter pub get                    # also writes ios/Flutter/Generated.xcconfig
cd ios && pod install && cd ..     # installs the iOS parts of the plugins
open ios/Runner.xcworkspace        # the workspace, not Runner.xcodeproj
```

In Xcode: select **Runner**, open **Signing & Capabilities**, pick your team (a free
Apple ID works), and change the bundle identifier from `club.reelsociety.app` if Xcode
says it is taken. Plug in the iPhone, pick it at the top, and press Run. The first time,
the phone asks you to trust the developer under Settings > General > VPN & Device
Management, and to turn on Developer Mode.

Xcode builds with the settings from the last `flutter` command. To pick the demo or your
own server, run one of these first, then press Run in Xcode again:

```bash
flutter build ios --config-only --dart-define=DEMO=true                            # sample data, no server
flutter build ios --config-only --dart-define=API_URL=http://YOUR-MAC-IP:3001     # your own server
```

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

Invites are links only, like Discord. Each club's Invite friends button opens a sheet with
a QR code, the link with Copy, and one-tap Text (Messages on iPhone, Google Messages on
Android), WhatsApp, Messenger and More (the phone's share menu). Leaders can reset the link,
which turns the old one off. The link is `PUBLIC_API_URL/join/TOKEN`, where TOKEN is 10 random
letters and digits: the API answers it with a page that message apps turn into a Reel Society
preview card, and sends people on to the web app's join screen (`APP_URL/join/TOKEN`), which
shows the club before they ask to join. Clubs made before this keep their old 8-character code
as the token. To join on a device where the link can't be tapped, paste it into Join a club.

`reelsociety://join/TOKEN` opens the app on the same join screen. The scheme is set
up in `android/app/src/main/AndroidManifest.xml` and `ios/Runner/Info.plist`.

## Cloud build with Codemagic (no new Mac needed)

`codemagic.yaml` at the root of the repository builds a signed iPhone release on
Codemagic's Mac and uploads it to TestFlight. Codemagic's free personal plan
comes with a monthly allowance of Mac build minutes; check its pricing page for
the current amount. TestFlight needs a paid Apple Developer Program membership.

One-time setup:

1. In App Store Connect, create the app with bundle id `club.reelsociety.app`
   (or your own, and change it in Xcode and `codemagic.yaml`).
2. In App Store Connect > Users and Access > Integrations, make an API key with
   App Manager access. Download the `.p8` file once, and note the Issuer ID and Key ID.
3. In Codemagic: Team integrations > Developer Portal > Manage keys > Add key. Give it
   the name you put in `codemagic.yaml` under `app_store_connect`.
4. In Codemagic: codemagic.yaml settings > Code signing identities. Under iOS
   certificates, choose Generate certificate. Under iOS provisioning profiles,
   choose Fetch profiles.
5. In Codemagic: add an environment variable group named `reel_society` with
   `API_URL` set to your server's public https address, for example
   `https://reelsociety.example.com` (no `/api` at the end).
6. Fill in `APP_STORE_APPLE_ID` in `codemagic.yaml`, push, and start the
   `ios-testflight` workflow.

### Which server the app talks to

The app reads its server from `--dart-define=API_URL=...` at build time
(`lib/config/app_config.dart`). Without it, it uses `http://localhost:3001`,
which only works in the Simulator on the same Mac as the server. A TestFlight
build for friends needs a server their phones can reach over the internet,
on https: iOS blocks plain http except on your local network. On that server,
set `PUBLIC_API_URL` to the same https address (it's used in calendar links)
and `APP_URL` to the website's address (it's used in invite links).
