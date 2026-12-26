// Run with: flutter test
// The web demo answers the newer screens: profile extras, tastes, safety, club and movie night extras.
import 'package:flutter_test/flutter_test.dart';
import 'package:movie_suggestion_app/demo/demo_backend.dart';
import 'package:movie_suggestion_app/services/api_service.dart';

void main() {
  ApiService demo() => ApiService(baseUrl: 'http://demo/api', tokenProvider: () => 'demo', client: DemoBackend().client());

  test('name choice, tastes and avatar round-trip', () async {
    final a = demo();
    final me = await a.put('/me/name', {'realName': 'Ruben G', 'showRealName': true}) as Map;
    expect(me['name'], 'Ruben G');
    final back = await a.put('/me/name', {'realName': 'Ruben G', 'showRealName': false}) as Map;
    expect(back['name'], 'Ruben');
    final t = await a.put('/me/tastes', {'favoriteGenres': [35, 18]}) as Map;
    expect(t['favorite_genres'], [35, 18]);
    final av = await a.put('/me/avatar', {'preset': 'popcorn'}) as Map;
    expect(av['avatar']['id'], 'popcorn');
    final p = await a.get('/me/profile') as Map;
    expect((p['badges'] as List).isNotEmpty, isTrue);
  });

  test('blocks, reports and feedback answer', () async {
    final a = demo();
    final list = await a.post('/me/blocks', {'userId': 5}) as List;
    expect(list.single['username'], isNotEmpty);
    expect(await a.delete('/me/blocks/5'), isEmpty);
    expect((await a.post('/reports', {'kind': 'chat', 'id': 1}) as Map)['message'], contains('leader'));
    expect((await a.post('/feedback', {'kind': 'idea', 'message': 'hi'}) as Map)['message'], contains('Thanks'));
  });

  test('predictions, hot take and leaving a club', () async {
    final a = demo();
    await a.put('/sessions/101/prediction', {'guess': 4.5});
    final p = await a.get('/sessions/101/predictions') as Map;
    expect(p['mine'], 4.5);
    final h = await a.get('/sessions/101/hot-take') as Map;
    expect(h['take']['question'], isNotEmpty);
    await a.post('/sessions/101/hot-take/vote', {'choice': 'b'});
    final h2 = await a.get('/sessions/101/hot-take') as Map;
    expect(h2['results']['b'], 1);
    // Ruben leads club 1, so he has to hand over leadership first
    await expectLater(a.post('/groups/1/leave'), throwsA(anything));
    await a.put('/groups/1/leader', {'userId': 2});
    expect((await a.post('/groups/1/leave') as Map)['left'], isTrue);
  });

  test('video reviews show in the demo chat as each person\'s first message, with captions', () async {
    final chat = await demo().get('/sessions/101/chat') as Map;
    final msgs = (chat['messages'] as List).cast<Map>();
    final reviews = msgs.where((m) => m['is_review'] == 1).toList();
    expect(reviews.length, 3);
    expect(reviews.where((r) => r['message_type'] == 'voice').length, 1);
    for (final r in reviews) {
      expect(r['message_type'], anyOf('video', 'voice'));
      expect(r['captions'], startsWith('WEBVTT'));
      expect(msgs.firstWhere((m) => m['user_id'] == r['user_id'])['id'], r['id']);
    }
  });
}
