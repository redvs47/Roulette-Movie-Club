import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;

/// Where the app finds the API.
///
/// Pass your server at build time to override the defaults:
///   flutter run --dart-define=API_URL=http://192.168.1.50:3001
/// On a physical phone, use your computer's LAN address, not localhost.
class AppConfig {
  static const String _override = String.fromEnvironment('API_URL');

  /// Shown in Send Feedback so problems can be matched to a release
  static const String appVersion = '1.0.0';

  /// Server root without /api, e.g. http://10.0.2.2:3001
  static String get apiOrigin {
    if (_override.isNotEmpty) return _override.replaceAll(RegExp(r'/+$'), '');
    if (!kIsWeb && Platform.isAndroid) return 'http://10.0.2.2:3001'; // Android emulator
    return 'http://localhost:3001'; // iOS simulator, desktop, web
  }

  static String get baseUrl => '$apiOrigin/api';

  /// The Privacy Policy and Terms pages the server shows, in the app's language
  static Uri legalPage(String page, String lang) => Uri.parse('$apiOrigin/$page?lang=$lang');

  /// Custom scheme for invite links: reelsociety://join/CODE
  static const String linkScheme = 'reelsociety';
}
