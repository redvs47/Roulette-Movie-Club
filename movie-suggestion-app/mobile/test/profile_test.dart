import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:movie_suggestion_app/demo/demo_backend.dart';
import 'package:movie_suggestion_app/models/models.dart';
import 'package:movie_suggestion_app/screens/profile_screen.dart';
import 'package:movie_suggestion_app/services/api_service.dart';
import 'package:movie_suggestion_app/widgets/stars.dart';

ApiService demoApi() => ApiService(client: DemoBackend().client(), baseUrl: 'https://demo.invalid/api', tokenProvider: () => 'demo');

void main() {
  test('ratings, watched list and Year in Review parse from the server shape', () {
    final r = RatingsResult.fromJson({
      'average': 4.5, 'count': 2, 'locked': false,
      'mine': {'stars': 4, 'review': 'Good'},
      'ratings': [
        {'user_id': 1, 'username': 'ruben', 'stars': 4, 'review': 'Good'},
        {'user_id': 2, 'username': 'maya', 'stars': 5, 'review': null},
      ],
    });
    expect(r.myStars, 4);
    expect(r.ratings[1].username, 'maya');
    final w = WatchedMovie.fromJson({'session_id': 7, 'group_id': 1, 'group_name': 'Club', 'movie_title': 'Heat', 'watched_at': '2026-12-19 03:00:00', 'stars': 5, 'review': 'Yes', 'picked_by': 'devon'});
    expect(w.pickedBy, 'devon');
    expect(w.watchedAt, isNotNull);
    final y = YearReview.fromJson({'year': 2026, 'watched_count': 3, 'average_rating': 4.3, 'picks': 1, 'top_rated': [], 'clubs': [
      {'group_id': 1, 'name': 'Club', 'movies': 3, 'average': 4.1, 'best_picker': {'username': 'priya', 'average': 4.6}, 'top_movie': {'title': 'Heat'}},
    ]});
    expect(y.clubs.first.bestPicker, 'priya');
    expect(shortDate(DateTime(2026, 12, 19)), 'Dec 19, 2026');
  });

  test('the demo saves a rating and lists every watched movie with its review', () async {
    final a = demoApi();
    final before = await a.getWatched();
    expect(before.length, greaterThanOrEqualTo(4));
    expect(before.any((m) => (m.review ?? '').isNotEmpty), isTrue);
    await a.saveRating(101, 2, 'Changed my mind.');
    final r = await a.getRatings(101);
    expect(r.myStars, 2);
    expect(r.locked, isFalse);
    expect((await a.getWatched()).firstWhere((m) => m.sessionId == 101).review, 'Changed my mind.');
    final y = await a.getYear();
    expect(y.watchedCount, before.length);
    expect(y.clubs, isNotEmpty);
  });

  test('the demo club page has members, a movie night, history with reviews, and a leader-only design choice', () async {
    final a = demoApi();
    final p = await a.getClubPage(1);
    expect(p.layout, 'poster');
    expect(p.isLeader, isTrue);
    expect(p.members.first, 'Ruben');
    expect(p.active, isNotNull);
    expect(p.history, isNotEmpty);
    expect(p.history.any((h) => h.reviewText != null), isTrue);
    await a.setClubLayout(1, 'stubs');
    expect((await a.getClubPage(1)).isStubs, isTrue);
    expect((await a.getClubPage(2)).isStubs, isTrue);
    expect(() => a.setClubLayout(2, 'poster'), throwsA(isA<ApiException>()));
    final g = await a.createGroup('Test Club', 'solo', layout: 'stubs');
    expect((await a.getClubPage(g.id)).isStubs, isTrue);
  });

  test('in the demo, a member vetoes the pick once and the wheel spins again without it', () async {
    final a = demoApi();
    final first = await a.spin(102);
    var s = await a.getSession(102);
    expect(s.canVeto, isTrue);
    final again = await a.veto(102);
    expect(again.selected.id, isNot(first.selected.id));
    s = await a.getSession(102);
    expect(s.me.usedVeto, isTrue);
    expect(s.canVeto, isFalse);
    expect(s.vetoNotes.single, contains('Ruben vetoed'));
    expect(() => a.veto(102), throwsA(isA<ApiException>()));
  });

  testWidgets('tapping a watched movie opens a pop-up with the full review', (tester) async {
    final movie = WatchedMovie(sessionId: 1, groupId: 1, groupName: 'Friday Night Picks', title: 'Midnight Ferry', stars: 4,
        review: 'That last scene on the dock got me. The middle drags a little, but the ending makes up for it.');
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Builder(
          builder: (ctx) => WatchedRow(
            movie: movie,
            onTap: () => showModalBottomSheet(context: ctx, builder: (_) => ReviewSheet(movie: movie, onOpenNight: () {})),
          ),
        ),
      ),
    ));
    await tester.tap(find.byType(WatchedRow));
    await tester.pumpAndSettle();
    expect(find.text(movie.review!), findsWidgets);
    expect(find.text('Edit Review'), findsOneWidget);
  });
}
