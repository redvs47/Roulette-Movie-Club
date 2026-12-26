// Run with: flutter test
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:movie_suggestion_app/models/models.dart';
import 'package:movie_suggestion_app/theme/app_theme.dart';
import 'package:movie_suggestion_app/util/session_logic.dart';

MovieSession session(Map<String, dynamic> overrides) => MovieSession.fromJson({
      'id': 1,
      'group_id': 2,
      'group_name': 'Friday Club',
      'status': 'watching',
      'watch_model': 'solo',
      'selected_movie_id': 5,
      'is_leader': 0,
      'member_count': 2,
      'me': {'has_suggested': true, 'has_watched': 0, 'personal_watch_date': null, 'has_reviewed': false},
      ...overrides,
    });

void main() {
  group('handoff bugs (mobile)', () {
    test('Solo Mode shows the watch date step and the review form after the pick', () {
      final v = SessionView.of(session({}));
      expect(v.needsWatchDate, isTrue);
      expect(v.canReview, isFalse, reason: 'the video review comes after watching');
      expect(v.needsWatchFirst, isTrue);
      expect(v.chatUnlocked, isFalse);
      final watched = SessionView.of(session({'me': {'has_suggested': true, 'has_watched': 1, 'has_reviewed': false}}));
      expect(watched.canReview, isTrue);
    });

    test('reviews in { locked, reviews } shape parse without crashing', () {
      final locked = normalizeReviews({'locked': true, 'reviews': [], 'review_count': 2});
      expect(locked.locked, isTrue);
      expect(locked.reviewCount, 2);
      final open = normalizeReviews({
        'locked': false,
        'reviews': [
          {'id': 1, 'user_id': 3, 'username': 'ana', 'video_url': '/media/videos/a.mp4?t=x', 'created_at': '2030-01-01 10:00:00'}
        ],
      });
      expect(open.reviews.single.videoUrl, '/media/videos/a.mp4?t=x');
      expect(normalizeReviews([]).reviews, isEmpty);
      expect(normalizeReviews(null).locked, isTrue);
    });

    test('suggestions include the required TMDB id and the poster path', () {
      final body = suggestionPayload(MovieResult(tmdbId: 949, title: 'Heat', releaseYear: '1995', posterPath: '/heat.jpg'));
      expect(body['tmdbId'], 949);
      expect(body['movieTitle'], 'Heat');
      expect(body['posterPath'], '/heat.jpg');
      expect(suggestionPayload(MovieResult(tmdbId: 1, title: 'X', releaseYear: 'N/A'))['releaseYear'], isNull);
    });

    test('approve and deny use the pending-request route', () {
      expect(pendingActionPath(4, 9, 'approve'), '/groups/4/pending/9/approve');
      expect(pendingActionPath(4, 9, 'deny'), '/groups/4/pending/9/deny');
      expect(() => pendingActionPath(4, 9, 'nope'), throwsArgumentError);
    });

    test('pending requests load only for groups the user leads', () {
      final groups = [
        Group.fromJson({'id': 1, 'name': 'A', 'is_leader': 1, 'pending_count': 2}),
        Group.fromJson({'id': 2, 'name': 'B', 'is_leader': 0, 'pending_count': 0}),
        Group.fromJson({'id': 3, 'name': 'C', 'is_leader': 1, 'pending_count': 0}),
      ];
      expect(groupsWithPendingRequests(groups).map((g) => g.id), [1]);
    });
  });

  group('session view', () {
    test('chat unlocks after your own review', () {
      expect(SessionView.of(session({'me': {'has_reviewed': true}})).chatUnlocked, isTrue);
    });

    test('Party Mode shows the calendar once the time is locked in', () {
      final s = session({'watch_model': 'party', 'scheduled_watch_time': '2030-01-01T20:00:00.000Z'});
      expect(SessionView.of(s).showCalendar, isTrue);
      expect(SessionView.of(s).needsWatchDate, isFalse);
    });

    test('the spin needs two suggestions while collecting', () {
      final s = session({'status': 'collecting_suggestions', 'selected_movie_id': null});
      final one = [Suggestion(id: 1, userId: 1, username: 'a', movieTitle: 'A')];
      expect(canSpin(s, one), isFalse);
      expect(canSpin(s, [...one, Suggestion(id: 2, userId: 2, username: 'b', movieTitle: 'B')]), isTrue);
    });

    test('the re-spin follows the server flag', () {
      expect(SessionView.of(session({'is_leader': 1, 'can_respin': true})).canRespin, isTrue);
      expect(SessionView.of(session({'is_leader': 1, 'can_respin': false})).canRespin, isFalse);
    });

    test('only the leader picks the watch mode', () {
      expect(SessionView.of(session({'status': 'collecting_suggestions', 'is_leader': 1})).canChooseMode, isTrue);
      expect(SessionView.of(session({'status': 'collecting_suggestions'})).canChooseMode, isFalse);
    });
  });

  group('helpers', () {
    test('server timestamps without a zone are read as UTC', () {
      final t = parseServerTime('2030-01-01 12:00:00')!;
      expect(t.toUtc(), DateTime.utc(2030, 1, 1, 12));
    });

    test('voting slots group by day and ties all lead', () {
      final slots = [
        TimeSlot(id: 1, time: DateTime(2030, 3, 2, 20), voteCount: 1, myVote: false, voters: const []),
        TimeSlot(id: 2, time: DateTime(2030, 3, 1, 20), voteCount: 3, myVote: true, voters: const []),
        TimeSlot(id: 3, time: DateTime(2030, 3, 1, 22), voteCount: 3, myVote: false, voters: const []),
      ];
      final days = groupSlotsByDay(slots);
      expect(days.length, 2);
      expect(days.first.value.map((s) => s.id), [2, 3]);
      expect(leadingSlotIds(slots), [2, 3]);
    });

    test('the reveal ends on the pick', () {
      final c = [1, 2, 3].map((i) => Suggestion(id: i, userId: i, username: '', movieTitle: '$i')).toList();
      final seq = revealSequence(c, 2, laps: 2);
      expect(seq.last.id, 2);
      expect(seq.length, 8);
    });

    test('invite codes come out of app links and web links', () {
      expect(inviteCodeFromUri(Uri.parse('reelsociety://join/aB3dE5gH7k')), 'aB3dE5gH7k');
      expect(inviteCodeFromUri(Uri.parse('https://club.example.com/join/aB3dE5gH7k')), 'aB3dE5gH7k');
      expect(inviteCodeFromUri(Uri.parse('https://club.example.com/session/4')), isNull);
    });

    test('time left and seconds read naturally', () {
      final now = DateTime(2030, 1, 1);
      expect(timeLeft(DateTime(2030, 1, 3), now: now), '2 days left');
      expect(timeLeft(DateTime(2030, 1, 1, 5), now: now), '5 hours left');
      expect(formatSeconds(179), '2:59');
    });

    test('the theme is dark with the Ruber+ blue accent', () {
      final theme = AppTheme.dark();
      expect(theme.brightness, Brightness.dark);
      expect(theme.colorScheme.primary, const Color(0xFF027AC3));
      expect(theme.scaffoldBackgroundColor, AppColors.bg);
    });
  });

  group('home screen', () {
    test('club art is stable and matches the web palette', () {
      final a = clubArt('Friday Night Picks');
      expect(clubArt('Friday Night Picks'), a);
      expect(a.letters, 'FN');
      expect(clubArtPalette.map((c) => c[0]), contains(a.from));
    });

    test('the home banner features a movie you still need to watch', () {
      HomeNight n(int id, String status, String? title, bool watched) =>
          HomeNight(sessionId: id, groupId: 1, groupName: 'Club', status: status, movieTitle: title, meWatched: watched);
      final active = [n(1, 'collecting_suggestions', null, false), n(2, 'watching', 'Heat', true), n(3, 'watching', 'Alien', false)];
      expect(featuredNight(active)!.sessionId, 3);
      expect(featuredNight([active[1]])!.sessionId, 2);
      expect(featuredNight([active[0]])!.sessionId, 1, reason: 'a wheel waiting to spin gets the banner');
      expect(featuredNight([]), isNull);
    });

    test('home lines say where each movie night stands', () {
      final now = DateTime.utc(2026, 12, 25, 12);
      expect(homeLine(HomeNight(sessionId: 1, groupId: 1, groupName: 'C', status: 'collecting_suggestions', suggestionCount: 2, memberCount: 4), now: now),
          'Suggesting · 2 of 4 in');
      expect(homeLine(HomeNight(sessionId: 1, groupId: 1, groupName: 'C', status: 'voting'), now: now), 'Voting on a time');
      expect(homeLine(HomeNight(sessionId: 1, groupId: 1, groupName: 'C', status: 'watching', deadline: DateTime.utc(2026, 12, 30, 12)), now: now),
          'Watching · 5 days left');
    });

    test('GET /home parses into active and recent nights', () {
      final d = HomeData.fromJson({
        'active': [
          {'session_id': 4, 'group_id': 2, 'group_name': 'Friday', 'status': 'watching', 'movie_title': 'Heat', 'member_count': 3, 'watched_count': 1, 'me_watched': false}
        ],
        'recent': [],
      });
      expect(d.active.single.picked, isTrue);
      expect(d.active.single.watchedCount, 1);
      expect(d.recent, isEmpty);
    });
  });

  group('invites', () {
    test('a pasted invite link gives back its token, keeping upper and lower case', () {
      expect(normalizeInviteCode('https://api.example.com/join/aB3dE5gH7k'), 'aB3dE5gH7k');
      expect(normalizeInviteCode(' reelsociety://join/aB3dE5gH7k '), 'aB3dE5gH7k');
      expect(shortLink('https://api.example.com/join/aB3dE5gH7k'), 'api.example.com/join/aB3dE5gH7k');
    });

    test('the shared message is the club and the link, with no code to type', () {
      const url = 'https://api.example.com/join/aB3dE5gH7k';
      final msg = inviteMessage('Friday Night Picks', url);
      expect(msg, 'Join my movie club Friday Night Picks on Reel Society! $url');
      final links = shareLinks('Friday Night Picks', url);
      expect(links['text'].toString(), 'sms:?&body=${Uri.encodeComponent(msg)}');
      expect(links['whatsapp'].toString(), 'https://wa.me/?text=${Uri.encodeComponent(msg)}');
      expect(links['messenger'].toString(), 'fb-messenger://share/?link=${Uri.encodeComponent(url)}');
    });

    test('the share link falls back to the API address on an older server', () {
      expect(inviteUrlFor('aB3dE5gH7k', null, 'http://10.0.2.2:3001'), 'http://10.0.2.2:3001/join/aB3dE5gH7k');
      expect(inviteUrlFor('aB3dE5gH7k', 'https://x/join/aB3dE5gH7k', 'http://y'), 'https://x/join/aB3dE5gH7k');
    });
  });
}
