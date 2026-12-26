import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:movie_suggestion_app/screens/dashboard_screen.dart';
import 'package:movie_suggestion_app/util/watch_modes.dart';

void main() {
  test('each mode has a Title Case name and a one-sentence description', () {
    expect(watchModes.map((m) => m.name), ['Solo Mode', 'Party Mode']);
    for (final m in watchModes) {
      expect(m.description.endsWith('.'), isTrue);
      expect('.'.allMatches(m.description).length, 1);
    }
    expect(watchModeInfo('party').name, 'Party Mode');
    expect(watchModeInfo(null).id, 'solo');
  });

  testWidgets('the picker shows each description and reports a tap', (tester) async {
    String picked = 'solo';
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: StatefulBuilder(builder: (ctx, set) => ModePicker(value: picked, onChanged: (v) => set(() => picked = v)))),
    ));
    for (final m in watchModes) {
      expect(find.text(m.description), findsOneWidget);
    }
    await tester.tap(find.text('Party Mode'));
    await tester.pump();
    expect(picked, 'party');
  });
}
