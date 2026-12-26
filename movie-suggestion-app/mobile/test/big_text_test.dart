// Run with: flutter test
// Every main screen at twice the normal text size, on a phone-sized screen, in
// English and in Spanish. A layout that overflows fails the test.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:movie_suggestion_app/demo/demo_backend.dart';
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/models/models.dart';
import 'package:movie_suggestion_app/screens/club_screen.dart';
import 'package:movie_suggestion_app/screens/dashboard_screen.dart';
import 'package:movie_suggestion_app/screens/privacy_screen.dart';
import 'package:movie_suggestion_app/screens/session_screen.dart';
import 'package:movie_suggestion_app/screens/settings_screen.dart';
import 'package:movie_suggestion_app/screens/tour_screen.dart';
import 'package:movie_suggestion_app/screens/welcome_screen.dart';
import 'package:movie_suggestion_app/services/api_service.dart';
import 'package:movie_suggestion_app/services/auth_service.dart';
import 'package:movie_suggestion_app/services/pending_invite.dart';
import 'package:movie_suggestion_app/services/theme_controller.dart';
import 'package:movie_suggestion_app/services/token_store.dart';
import 'package:movie_suggestion_app/theme/app_theme.dart';

Future<void> _font(String family, List<String> files) async {
  final l = FontLoader(family);
  for (final f in files) {
    if (File(f).existsSync()) l.addFont(Future.value(ByteData.view(Uint8List.fromList(File(f).readAsBytesSync()).buffer)));
  }
  await l.load();
}

double _scale = 2;

void main() {
  setUpAll(() async {
    const a = 'assets/fonts/';
    await _font('BigShouldersDisplay', ['${a}BigShouldersDisplay-ExtraBold.ttf', '${a}BigShouldersDisplay-Black.ttf']);
    await _font('InstrumentSans', ['${a}InstrumentSans-Regular.ttf', '${a}InstrumentSans-SemiBold.ttf', '${a}InstrumentSans-Bold.ttf']);
    await _font('Fraunces', ['${a}Fraunces-Medium.ttf', '${a}Fraunces-Bold.ttf', '${a}Fraunces-Black.ttf']);
    await _font('PublicSans', ['${a}PublicSans-Regular.ttf', '${a}PublicSans-SemiBold.ttf', '${a}PublicSans-Bold.ttf']);
    final root = Platform.environment['FLUTTER_ROOT'] ?? '';
    await _font('MaterialIcons', ['$root/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf']);
    I18n.useDictionary(json.decode(File('assets/i18n/es.json').readAsStringSync()) as Map<String, dynamic>);
  });
  tearDown(() => I18n.lang = 'en');

  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 6; i++) {
      await t.pump(const Duration(milliseconds: 300));
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
    }
  }

  Future<void> show(WidgetTester t, Widget screen, {String theme = 'marquee-blue', Future<void> Function()? then}) async {
    t.view.physicalSize = const Size(390 * 3, 844 * 3);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'reel-theme': theme, 'token': 'demo', 'user': '{"id":1,"username":"Ruben","email":"demo@example.com"}'});
    final prefs = await SharedPreferences.getInstance();
    final auth = await AuthService.load(prefs, MemoryTokenStore('demo'));
    final themes = ThemeController(prefs);
    final api = ApiService(client: DemoBackend().client(), baseUrl: 'https://demo.invalid/api', tokenProvider: () => 'demo');
    await t.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider<AuthService>.value(value: auth),
        ChangeNotifierProvider<ThemeController>.value(value: themes),
        Provider<ApiService>.value(value: api),
        ChangeNotifierProvider<PendingInvite>(create: (_) => PendingInvite()),
      ],
      child: MaterialApp(
        theme: AppTheme.build(themes.palette),
        builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(_scale)), child: child!),
        home: screen,
      ),
    ));
    await settle(t);
    if (then != null) {
      await then();
      await settle(t);
    }
  }

  final club = Group(id: 1, name: 'Friday Night Picks', createdBy: 1, inviteCode: 'fNp7Kq2xRm', defaultWatchModel: 'solo', memberCount: 5, isLeader: true, pendingCount: 0);
  final stubs = Group(id: 2, name: 'Anime Nation Watch Club', createdBy: 3, inviteCode: 'aN9mWc4Lzt', defaultWatchModel: 'party', memberCount: 4, isLeader: false, pendingCount: 0);

  for (final lang in ['en', 'es']) {
    void big(String name, Widget Function() screen, {String theme = 'marquee-blue', Future<void> Function(WidgetTester)? then}) {
      testWidgets('$name, big text, $lang', (t) async {
        I18n.lang = lang;
        await show(t, screen(), theme: theme, then: then == null ? null : () => then(t));
      });
    }

    big('home', () => const DashboardScreen());
    big('clubs tab', () => const DashboardScreen(), then: (t) async => t.tap(find.byType(NavigationDestination).at(1)));
    big('profile tab', () => const DashboardScreen(), theme: 'program-light', then: (t) async => t.tap(find.byType(NavigationDestination).at(3)));
    big('club page, posters', () => ClubScreen(group: club));
    big('club page, stubs', () => ClubScreen(group: stubs), theme: 'program-dark');
    big('movie night', () => const SessionScreen(sessionId: 101));
    big('movie night, picking', () => const SessionScreen(sessionId: 102), theme: 'marquee-gold');
    big('settings', () => const SettingsScreen());
    big('privacy and safety', () => const PrivacyScreen());
    big('sign-up questions', () => const WelcomeScreen());
    big('quick tour', () => const TourScreen());
  }

  // At normal text size: every tap target is at least 48 by 48 (44 on iPhone),
  // every button and link has a label for screen readers, and text is readable.
  void guidelines(String name, Widget Function() screen, {String theme = 'marquee-blue', Future<void> Function(WidgetTester)? then}) {
    testWidgets('$name meets tap target, label and contrast guidelines', (t) async {
      final handle = t.ensureSemantics();
      _scale = 1;
      addTearDown(() => _scale = 2);
      await show(t, screen(), theme: theme, then: then == null ? null : () => then(t));
      await expectLater(t, meetsGuideline(androidTapTargetGuideline));
      await expectLater(t, meetsGuideline(iOSTapTargetGuideline));
      await expectLater(t, meetsGuideline(labeledTapTargetGuideline));
      await expectLater(t, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  }

  for (final th in ['marquee-blue', 'marquee-gold', 'program-light', 'program-dark']) {
    guidelines('home ($th)', () => const DashboardScreen(), theme: th);
    guidelines('profile ($th)', () => const DashboardScreen(), theme: th, then: (t) async => t.tap(find.byType(NavigationDestination).at(3)));
    guidelines('club page ($th)', () => ClubScreen(group: club), theme: th);
    guidelines('movie night ($th)', () => const SessionScreen(sessionId: 101), theme: th);
    guidelines('settings ($th)', () => const SettingsScreen(), theme: th);
  }
}
