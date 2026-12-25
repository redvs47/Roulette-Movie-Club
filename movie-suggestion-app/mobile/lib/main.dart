import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'demo/demo_backend.dart';

import 'screens/auth_screen.dart';
import 'screens/dashboard_screen.dart';
import 'screens/notifications_screen.dart';
import 'screens/session_screen.dart';
import 'services/api_service.dart';
import 'services/auth_service.dart';
import 'services/pending_invite.dart';
import 'theme/app_theme.dart';
import 'util/session_logic.dart';

/// Build with --dart-define=DEMO=true for a demo that runs on sample data in
/// memory, with no server, already signed in as a sample user.
const bool kDemo = bool.fromEnvironment('DEMO');

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  DemoBackend? demo;
  if (kDemo) {
    demo = DemoBackend();
    // ignore: invalid_use_of_visible_for_testing_member
    SharedPreferences.setMockInitialValues({
      'token': 'demo',
      'user': '{"id":1,"username":"ruben","email":"demo@example.com"}',
    });
  }
  final prefs = await SharedPreferences.getInstance();
  final auth = AuthService(prefs);
  final api = ApiService(
    client: demo?.client(),
    baseUrl: kDemo ? 'https://demo.invalid/api' : null,
    tokenProvider: () => auth.token,
    onUnauthorized: () => auth.logout(),
  );

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider<AuthService>.value(value: auth),
        Provider<ApiService>.value(value: api),
        ChangeNotifierProvider<PendingInvite>(create: (_) => PendingInvite()),
      ],
      child: const MovieClubApp(),
    ),
  );
}

class MovieClubApp extends StatefulWidget {
  const MovieClubApp({super.key});

  @override
  State<MovieClubApp> createState() => _MovieClubAppState();
}

class _MovieClubAppState extends State<MovieClubApp> {
  final _appLinks = AppLinks();
  StreamSubscription<Uri>? _linkSub;

  @override
  void initState() {
    super.initState();
    _linkSub = _appLinks.uriLinkStream.listen(_handleLink, onError: (_) {});
  }

  void _handleLink(Uri uri) {
    final code = inviteCodeFromUri(uri);
    if (code != null && mounted) context.read<PendingInvite>().set(code);
  }

  @override
  void dispose() {
    _linkSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Reel Society',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.dark(),
      darkTheme: AppTheme.dark(),
      themeMode: ThemeMode.dark,
      builder: kDemo
          ? (context, child) => Column(children: [
                const Material(
                  color: AppColors.accent,
                  child: SafeArea(
                    bottom: false,
                    child: SizedBox(
                      width: double.infinity,
                      height: 26,
                      child: Center(
                        child: Text('Demo with sample data. Nothing is saved.',
                            style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                      ),
                    ),
                  ),
                ),
                Expanded(child: MediaQuery.removePadding(context: context, removeTop: true, child: child!)),
              ])
          : null,
      home: Consumer<AuthService>(
        builder: (context, auth, _) => auth.isAuthenticated ? const DashboardScreen() : const AuthScreen(),
      ),
      routes: {
        '/notifications': (_) => const NotificationsScreen(),
      },
      onGenerateRoute: (settings) {
        final name = settings.name ?? '';
        if (name.startsWith('/session/')) {
          final id = int.tryParse(name.split('/').last);
          if (id != null) return MaterialPageRoute(builder: (_) => SessionScreen(sessionId: id), settings: settings);
        }
        return null;
      },
    );
  }
}
