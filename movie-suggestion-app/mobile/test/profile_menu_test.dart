// Run with: flutter test
// The profile circle on Home opens Account, Settings, More (Send Feedback, About) and Log Out.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:movie_suggestion_app/services/auth_service.dart';
import 'package:movie_suggestion_app/services/token_store.dart';
import 'package:movie_suggestion_app/widgets/profile_menu.dart';

void main() {
  testWidgets('the menu lists Account, Settings, More and Log Out, and asks before logging out', (t) async {
    SharedPreferences.setMockInitialValues({'token': 'demo', 'user': '{"id":1,"username":"Ruben","email":"demo@example.com"}'});
    final auth = await AuthService.load(await SharedPreferences.getInstance(), MemoryTokenStore('demo'));
    var account = 0;
    await t.pumpWidget(ChangeNotifierProvider<AuthService>.value(
      value: auth,
      child: MaterialApp(
        routes: {'/settings': (_) => const Scaffold(body: Text('Settings page')), '/about': (_) => const Scaffold(body: Text('About page'))},
        home: Scaffold(appBar: AppBar(actions: [ProfileMenuButton(onAccount: () => account++)])),
      ),
    ));
    await t.tap(find.bySemanticsLabel('Account menu'));
    await t.pumpAndSettle();
    for (final label in ['Account', 'Settings', 'More', 'Log Out']) {
      expect(find.text(label), findsOneWidget);
    }
    expect(find.text('Privacy & Safety'), findsNothing);
    await t.tap(find.text('More'));
    await t.pumpAndSettle();
    expect(find.text('Send Feedback'), findsOneWidget);
    expect(find.text('About'), findsOneWidget);
    await t.tap(find.text('About'));
    await t.pumpAndSettle();
    expect(find.text('About page'), findsOneWidget);
    Navigator.of(t.element(find.text('About page'))).pop();
    await t.pumpAndSettle();

    await t.tap(find.bySemanticsLabel('Account menu'));
    await t.pumpAndSettle();
    await t.tap(find.text('Account'));
    await t.pumpAndSettle();
    expect(account, 1);

    await t.tap(find.bySemanticsLabel('Account menu'));
    await t.pumpAndSettle();
    await t.tap(find.text('Log Out'));
    await t.pumpAndSettle();
    expect(find.text('Log out of Reel Society?'), findsOneWidget);
    await t.tap(find.text('Cancel'));
    await t.pumpAndSettle();
    expect(auth.isAuthenticated, isTrue);
  });
}
