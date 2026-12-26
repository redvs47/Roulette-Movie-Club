import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:movie_suggestion_app/models/models.dart';
import 'package:movie_suggestion_app/services/auth_service.dart';
import 'package:movie_suggestion_app/services/token_store.dart';

void main() {
  test('a token saved by an older version moves into the Keychain and out of plain settings', () async {
    SharedPreferences.setMockInitialValues({'token': 'old-token', 'user': '{"id":1,"username":"ruben","email":"r@example.com"}'});
    final prefs = await SharedPreferences.getInstance();
    final store = MemoryTokenStore();
    final auth = await AuthService.load(prefs, store);
    expect(auth.isAuthenticated, isTrue);
    expect(auth.token, 'old-token');
    expect(await store.read(), 'old-token');
    expect(prefs.getString('token'), isNull);
  });

  test('signing in writes the token to the Keychain only, and logging out removes it', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final store = MemoryTokenStore();
    final auth = await AuthService.load(prefs, store);
    expect(auth.isAuthenticated, isFalse);
    await auth.setAuth('new-token', User(id: 2, username: 'maya', email: 'm@example.com'));
    expect(await store.read(), 'new-token');
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), contains('maya'));
    await auth.logout();
    expect(await store.read(), isNull);
    expect(prefs.getString('user'), isNull);
  });

  test('a saved name without a token, or a token without a name, is not signed in', () async {
    SharedPreferences.setMockInitialValues({'user': '{"id":1,"username":"ruben","email":"r@example.com"}'});
    final a = await AuthService.load(await SharedPreferences.getInstance(), MemoryTokenStore());
    expect(a.isAuthenticated, isFalse);
    SharedPreferences.setMockInitialValues({});
    final b = await AuthService.load(await SharedPreferences.getInstance(), MemoryTokenStore('t'));
    expect(b.isAuthenticated, isFalse);
  });
}
