import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/models.dart';
import 'token_store.dart';

/// Who is signed in. The login token lives in the Keychain (TokenStore); the
/// name and email shown on screen stay in the app's ordinary settings.
class AuthService extends ChangeNotifier {
  final SharedPreferences _prefs;
  final TokenStore _store;
  String? _token;
  User? _user;

  AuthService._(this._prefs, this._store, this._token, this._user);

  static Future<AuthService> load(SharedPreferences prefs, TokenStore store) async {
    // Earlier versions kept the token in plain settings: move it to the Keychain once
    final legacy = prefs.getString('token');
    if (legacy != null) {
      await store.write(legacy);
      await prefs.remove('token');
    }
    String? token = await store.read().catchError((_) => null);
    User? user;
    final userJson = prefs.getString('user');
    if (userJson != null) {
      try {
        user = User.fromJson(Map<String, dynamic>.from(json.decode(userJson)));
      } catch (_) {
        user = null;
      }
    }
    if (user == null || token == null) {
      token = null;
      user = null;
    }
    return AuthService._(prefs, store, token, user);
  }

  bool get isAuthenticated => _token != null && _user != null;

  /// Set right after sign-up, so the app can ask its quick questions once
  bool newAccount = false;
  String? get token => _token;
  User? get user => _user;

  /// Keeps the stored account current after a profile change
  Future<void> updateUser(User user) async {
    _user = user;
    await _prefs.setString('user', json.encode(user.toJson()));
    notifyListeners();
  }

  /// A new login token, as after a password change
  Future<void> updateToken(String token) async {
    _token = token;
    await _store.write(token);
    notifyListeners();
  }

  Future<void> setAuth(String token, User user) async {
    _token = token;
    _user = user;
    await _store.write(token);
    await _prefs.setString('user', json.encode(user.toJson()));
    notifyListeners();
  }

  Future<void> logout() async {
    if (_token == null && _user == null) return;
    _token = null;
    _user = null;
    await _store.delete();
    await _prefs.remove('user');
    notifyListeners();
  }
}
