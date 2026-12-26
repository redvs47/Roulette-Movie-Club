// Run with: flutter test
// Checks the exact requests the app sends, against a fake HTTP client.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:movie_suggestion_app/models/models.dart';
import 'package:movie_suggestion_app/demo/demo_backend.dart';
import 'package:movie_suggestion_app/services/api_service.dart';

void main() {
  late List<http.Request> sent;

  ApiService api(Object? Function(http.Request) respond, {int status = 200}) {
    sent = [];
    return ApiService(
      baseUrl: 'http://test/api',
      tokenProvider: () => 'tok',
      client: MockClient((req) async {
        sent.add(req);
        return http.Response(json.encode(respond(req)), status, headers: {'content-type': 'application/json'});
      }),
    );
  }

  test('joining uses the invite route, not a group id', () async {
    final a = api((_) => {'groupName': 'Friday Club'});
    final name = await a.joinGroup(' https://api.example.com/join/aB3dE5gH7k ');
    expect(sent.single.method, 'POST');
    expect(sent.single.url.path, '/api/groups/join/aB3dE5gH7k');
    expect(sent.single.headers['Authorization'], 'Bearer tok');
    expect(name, 'Friday Club');
  });

  test('suggestions send tmdbId and posterPath', () async {
    final a = api((_) => {'id': 1});
    await a.suggest(7, MovieResult(tmdbId: 949, title: 'Heat', posterPath: '/heat.jpg', releaseYear: '1995'));
    final body = json.decode(sent.single.body) as Map;
    expect(sent.single.url.path, '/api/sessions/7/suggestions');
    expect(body['tmdbId'], 949);
    expect(body['posterPath'], '/heat.jpg');
  });

  test('marking as watched sends no date that could overwrite the watch date', () async {
    final a = api((_) => {'message': 'ok'});
    await a.markWatched(7);
    expect(sent.single.url.path, '/api/sessions/7/mark-watched');
    expect(sent.single.body, isEmpty);
  });

  test('reviews read the { locked, reviews } shape', () async {
    final a = api((_) => {'locked': true, 'reviews': [], 'review_count': 1});
    final r = await a.getReviews(7);
    expect(r.locked, isTrue);
    expect(r.reviewCount, 1);
  });

  test('chat text is sent as "content"', () async {
    final a = api((_) => {
          'id': 5,
          'data': {'id': 5, 'user_id': 1, 'username': 'me', 'message_type': 'text', 'content': 'hi', 'created_at': '2030-01-01 10:00:00'}
        });
    final m = await a.sendChatText(7, 'hi');
    expect((json.decode(sent.single.body) as Map)['content'], 'hi');
    expect(m.content, 'hi');
  });

  test('re-spin calls the leader route and reads the new pick', () async {
    final a = api((_) => {
          'selectedMovie': {'id': 2, 'user_id': 1, 'username': 'ana', 'movie_title': 'Alien'},
          'candidates': [
            {'id': 1, 'movie_title': 'Heat'},
            {'id': 2, 'movie_title': 'Alien'}
          ],
        });
    final r = await a.respin(7);
    expect(sent.single.url.path, '/api/sessions/7/respin');
    expect(r.selected.movieTitle, 'Alien');
    expect(r.candidates.length, 2);
  });

  test('approve calls the pending-request route', () async {
    final a = api((_) => {'message': 'ok'});
    await a.decidePending(3, 11, 'approve');
    expect(sent.single.url.path, '/api/groups/3/pending/11/approve');
  });

  test('server errors become readable messages, and a 401 logs out', () async {
    var loggedOut = false;
    final a = ApiService(
      baseUrl: 'http://test/api',
      tokenProvider: () => 'old',
      onUnauthorized: () => loggedOut = true,
      client: MockClient((req) async => http.Response(json.encode({'error': 'Invalid or expired token'}), 401)),
    );
    await expectLater(a.getGroups(), throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Invalid or expired token')));
    expect(loggedOut, isTrue);
  });

  test('signed video paths become absolute URLs', () {
    expect(ApiService.mediaUrl('/media/videos/a.mp4?t=x', origin: 'http://10.0.2.2:3001'), 'http://10.0.2.2:3001/media/videos/a.mp4?t=x');
    expect(ApiService.mediaUrl('https://cdn/x.mp4'), 'https://cdn/x.mp4');
  });

  test('the web demo serves sample data and the spin picks one of the suggestions', () async {
    final demo = DemoBackend();
    final api = ApiService(client: demo.client(), baseUrl: 'https://demo.invalid/api', tokenProvider: () => 'demo');
    final home = await api.getHome();
    expect(home.active.length, 2);
    final night = await api.getSession(101);
    expect(night.selectedMovieTitle, 'Midnight Ferry');
    final before = await api.getSuggestions(102);
    final pick = await api.spin(102);
    expect(before.map((s) => s.id), contains(pick.selected.id));
    expect((await api.getSession(102)).status, 'voting');
  });

  test('the club preview and a new code use the invite routes', () async {
    final a = api((req) => req.url.path.endsWith('/invite-code')
        ? {'invite_code': 'NEWC0DE1', 'invite_url': 'https://x/join/NEWC0DE1'}
        : {'group_id': 4, 'name': 'Horror Hangout', 'leader': 'sam', 'member_count': 3, 'watch_model': 'party', 'invite_code': 'hRr6vGx3Nq', 'is_member': false, 'is_pending': false});
    final p = await a.getInvitePreview('https://reelsociety.example/join/hRr6vGx3Nq');
    expect(sent.last.method, 'GET');
    expect(sent.last.url.path, '/api/invites/hRr6vGx3Nq');
    expect(p.name, 'Horror Hangout');
    expect(p.memberCount, 3);
    final r = await a.newInviteCode(4);
    expect(sent.last.method, 'POST');
    expect(sent.last.url.path, '/api/groups/4/invite-code');
    expect(r.code, 'NEWC0DE1');
  });

  test('the demo lets you preview and ask to join a club you are not in, and leaders get new codes', () async {
    final demo = DemoBackend();
    final a = ApiService(client: demo.client(), baseUrl: 'https://demo.invalid/api', tokenProvider: () => 'demo');
    final groups = await a.getGroups();
    expect(groups.map((g) => g.name), isNot(contains('Horror Hangout')));
    expect(groups.first.inviteUrl, endsWith('/join/${groups.first.inviteCode}'));
    final p = await a.getInvitePreview('reelsociety.example/join/hRr6vGx3Nq');
    expect(p.isMember, false);
    expect(await a.joinGroup('hRr6vGx3Nq'), 'Horror Hangout');
    expect((await a.getInvitePreview('hRr6vGx3Nq')).isPending, true);
    final mine = groups.firstWhere((g) => g.isLeader);
    final fresh = await a.newInviteCode(mine.id);
    expect(fresh.code, isNot(mine.inviteCode));
  });

  test('the demo shows sample streaming services with Watchmode credit', () async {
    final demo = DemoBackend();
    final api = ApiService(client: demo.client(), baseUrl: 'https://demo.invalid/api', tokenProvider: () => 'demo');
    final p = await api.watchProviders(91001);
    expect(p?['source'], 'watchmode');
    expect((p?['flatrate'] as List).isNotEmpty, isTrue);
    expect((p?['rent'] as List).first['price'], 3.99);
  });
}
