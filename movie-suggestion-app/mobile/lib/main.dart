import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'screens/auth_screen.dart';
import 'screens/dashboard_screen.dart';
import 'screens/notifications_screen.dart';
import 'screens/session_screen.dart';
import 'services/api_service.dart';
import 'services/auth_service.dart';
import 'services/pending_invite.dart';
import 'theme/app_theme.dart';
import 'util/session_logic.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final auth = AuthService(prefs);
  final api = ApiService(tokenProvider: () => auth.token, onUnauthorized: () => auth.logout());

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
      title: 'Roulette Movie Club',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.dark(),
      darkTheme: AppTheme.dark(),
      themeMode: ThemeMode.dark,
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
