// Run with: flutter test
// Spanish: the shared dictionary loads, sentences with names in them still match,
// and the app's Text shows Spanish once the language is set.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart' hide Text;
import 'package:flutter_test/flutter_test.dart';
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:movie_suggestion_app/widgets/stars.dart';

void main() {
  setUp(() {
    I18n.useDictionary(json.decode(File('assets/i18n/es.json').readAsStringSync()) as Map<String, dynamic>);
    I18n.lang = 'es';
  });
  tearDown(() => I18n.lang = 'en');

  test('the phone copy of the dictionary matches the shared one', () {
    expect(File('assets/i18n/es.json').readAsStringSync(), File('../i18n/es.json').readAsStringSync());
  });

  test('plain labels, sentences with names, and unknown text', () {
    expect(tr('Spin the Wheel'), 'Girar la ruleta');
    expect(tr('  Profile '), '  Perfil ');
    expect(tr('You suggested Heat. Waiting on the rest of the club.'), 'Sugeriste Heat. Esperando al resto del club.');
    expect(tr('Step 2 of 4'), 'Paso 2 de 4');
    expect(tr('Heat'), 'Heat');
    I18n.lang = 'en';
    expect(tr('Spin the Wheel'), 'Spin the Wheel');
  });

  test('dates follow the language', () {
    expect(shortDate(DateTime(2026, 12, 19)), '19 dic 2026');
    expect(formatSlot(DateTime(2027, 1, 1, 20)), 'vie, 1 ene · 8 p. m.');
  });

  testWidgets('Text shows Spanish, including rich text', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Column(children: [
        Text('Leave Club'),
        Text.rich(TextSpan(children: [TextSpan(text: 'Signed in as '), TextSpan(text: 'Ruben')])),
      ]),
    ));
    expect(find.text('Salir del club'), findsOneWidget);
    expect(find.textContaining('Sesión iniciada como'), findsOneWidget);
  });
}
