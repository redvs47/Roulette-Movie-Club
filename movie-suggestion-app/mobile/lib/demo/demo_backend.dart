import 'dart:convert';
import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// A pretend server for the web demo (build with --dart-define=DEMO=true).
/// Everything is sample data held in memory: nothing is saved or sent anywhere,
/// and a reload starts over. Movies and people are made up, and so are their
/// posters, which the web build ships in web/posters/.
class DemoBackend {
  static const meId = 1;
  final _rand = Random();
  final _now = DateTime.now().toUtc();

  late final Map<int, String> users = {1: 'Ruben', 2: 'Devon', 3: 'Maya', 4: 'Priya', 5: 'Jordan', 6: 'Sam'};

  late final List<Map<String, dynamic>> groups = [
    {'id': 1, 'name': 'Friday Night Picks', 'created_by': 1, 'invite_code': 'fNp7Kq2xRm', 'default_watch_model': 'solo', 'members': [1, 2, 3, 4, 5]},
    {'id': 2, 'name': 'Anime Nation Watch Club', 'created_by': 3, 'invite_code': 'aN9mWc4Lzt', 'default_watch_model': 'party', 'members': [1, 2, 3, 4], 'club_layout': 'stubs'},
    {'id': 3, 'name': 'Family Movie Sundays', 'created_by': 1, 'invite_code': 'sUn5dHy8Pe', 'default_watch_model': 'solo', 'members': [1, 5]},
    // Not one of yours: paste reelsociety.example/join/hRr6vGx3Nq into "Join another club" to see the join screen
    {'id': 4, 'name': 'Horror Hangout', 'created_by': 6, 'invite_code': 'hRr6vGx3Nq', 'default_watch_model': 'party', 'members': [2, 5, 6]},
  ];

  static String _inviteUrl(String code) => 'https://reelsociety.example/join/$code';

  static String _norm(String raw) {
    final m = RegExp(r'/join/([0-9A-Za-z-]+)').firstMatch(Uri.decodeComponent(raw));
    return (m != null ? m.group(1)! : raw).replaceAll(RegExp(r'[^0-9A-Za-z]'), '');
  }

  late final Map<int, Map<String, dynamic>> sessions = {
    101: {'id': 101, 'group_id': 1, 'status': 'watching', 'watch_model': 'solo', 'deadline_duration': 7,
      'deadline_date': _iso(_now.add(const Duration(days: 5, hours: 3))), 'scheduled_watch_time': null, 'selected_movie_id': 1001, 'created_at': _iso(_now.subtract(const Duration(days: 2)))},
    102: {'id': 102, 'group_id': 2, 'status': 'collecting_suggestions', 'watch_model': 'party', 'deadline_duration': 7,
      'deadline_date': null, 'scheduled_watch_time': null, 'selected_movie_id': null, 'created_at': _iso(_now.subtract(const Duration(hours: 20)))},
    103: {'id': 103, 'group_id': 3, 'status': 'closed', 'watch_model': 'solo', 'deadline_duration': 7,
      'deadline_date': _iso(_now.subtract(const Duration(days: 9))), 'scheduled_watch_time': null, 'selected_movie_id': 1010, 'created_at': _iso(_now.subtract(const Duration(days: 16)))},
    // Older movie nights, so Profile and Year in Review have history
    104: {'id': 104, 'group_id': 1, 'status': 'closed', 'watch_model': 'solo', 'deadline_duration': 7,
      'deadline_date': _iso(_now.subtract(const Duration(days: 21))), 'scheduled_watch_time': null, 'selected_movie_id': 1020, 'created_at': _iso(_now.subtract(const Duration(days: 28)))},
    105: {'id': 105, 'group_id': 2, 'status': 'closed', 'watch_model': 'party', 'deadline_duration': 7,
      'deadline_date': null, 'scheduled_watch_time': _iso(_now.subtract(const Duration(days: 35))), 'selected_movie_id': 1021, 'created_at': _iso(_now.subtract(const Duration(days: 40)))},
    106: {'id': 106, 'group_id': 1, 'status': 'closed', 'watch_model': 'solo', 'deadline_duration': 7,
      'deadline_date': _iso(_now.subtract(const Duration(days: 49))), 'scheduled_watch_time': null, 'selected_movie_id': 1022, 'created_at': _iso(_now.subtract(const Duration(days: 56)))},
  };

  late final Map<int, List<Map<String, dynamic>>> suggestions = {
    101: [
      _sug(1001, 4, 'Midnight Ferry', 2024, 91001),
      _sug(1002, 2, 'The Last Orchard', 2023, 91002),
      _sug(1003, 3, 'Low Tide', 2022, 91003),
      _sug(1004, 1, 'Hollow Creek', 2021, 91004),
    ],
    102: [
      _sug(1005, 3, 'Paper Lanterns', 2024, 91005),
      _sug(1006, 2, 'Signal Lost', 2023, 91006),
      _sug(1007, 4, 'Glass Garden', 2022, 91007),
    ],
    103: [_sug(1010, 5, 'Northbound', 2020, 91010)],
    104: [_sug(1020, 3, 'Night Market', 2023, 91020)],
    105: [_sug(1021, 1, 'Starlight Diner', 2022, 91021)],
    106: [_sug(1022, 5, 'The Quiet Valley', 2021, 91022)],
  };

  late final Map<int, Map<int, Map<String, dynamic>>> watch = {
    101: {
      1: {'has_watched': 1, 'personal_watch_date': _iso(_now.subtract(const Duration(hours: 30)))},
      2: {'has_watched': 1, 'personal_watch_date': _iso(_now.subtract(const Duration(days: 2)))},
      3: {'has_watched': 1, 'personal_watch_date': _iso(_now.subtract(const Duration(days: 1)))},
      4: {'has_watched': 0, 'personal_watch_date': _iso(_now.add(const Duration(days: 1, hours: 4)))},
      5: {'has_watched': 0, 'personal_watch_date': null},
    },
  };

  late final Map<int, Set<int>> reviewed = {101: {1, 2, 3}};

  // Vetoes by movie night: member -> the suggestion they vetoed
  final Map<int, Map<int, int>> vetoes = {};

  Set<int> _clubWatchedTmdb(int gid, int exceptSid) => {
        for (final x in sessions.values)
          if (x['group_id'] == gid && x['id'] != exceptSid && x['selected_movie_id'] != null && (x['status'] == 'watching' || x['status'] == 'closed'))
            suggestions[x['id']]!.firstWhere((m) => m['id'] == x['selected_movie_id'])['tmdb_id'] as int
      };

  List<Map<String, dynamic>> _wheelLeft(int sid) {
    final s = sessions[sid]!;
    final out = (vetoes[sid] ?? {}).values.toSet();
    final watched = _clubWatchedTmdb(s['group_id'] as int, sid);
    return suggestions[sid]!.where((x) => x['id'] != s['selected_movie_id'] && !out.contains(x['id']) && !watched.contains(x['tmdb_id'])).toList();
  }

  // Star ratings and written reviews, by movie night and member
  late final Map<int, Map<int, Map<String, dynamic>>> ratings = {
    101: {
      1: {'stars': 4, 'review': 'That last scene on the dock got me. The middle drags a little, but the ending makes up for it.'},
      2: {'stars': 5, 'review': 'Best pick we have had in months.'},
      3: {'stars': 4, 'review': 'Beautiful to look at. I want the soundtrack.'},
    },
    103: {1: {'stars': 5, 'review': 'Perfect Sunday movie. Everyone stayed awake, which is a first.'}, 5: {'stars': 4, 'review': 'Loved the train scenes.'}},
    104: {1: {'stars': 4, 'review': 'Fun and loud. The food stall chase was the highlight.'}, 2: {'stars': 4, 'review': null}, 3: {'stars': 5, 'review': 'My pick, and I stand by it.'}},
    105: {1: {'stars': 3, 'review': null}, 3: {'stars': 4, 'review': 'Cozy. Made me want pancakes at midnight.'}},
    106: {1: {'stars': 4, 'review': 'Quiet in a good way. Not much happens, and that is the point.'}, 4: {'stars': 3, 'review': 'Too slow for me.'}},
  };

  late final Map<int, List<Map<String, dynamic>>> chat = {
    101: [
      // Everyone's video review is their first message in the chat
      _review(1, 3, 1, 27, 'It got me at the dock scene.'),
      _msg(2, 3, 'Okay, that last scene on the dock. I did not see it coming.', 26),
      _review(3, 2, 2, 25, 'Best pick this month. The ending had me yelling at my TV.', voice: true),
      _msg(4, 2, 'Same! I rewatched the first ten minutes right after.', 25),
      _review(5, 1, 3, 21, 'Four stars from me.'),
      _msg(6, 1, 'Next pick is mine, so get ready.', 20),
      _msg(7, 3, 'Priya, no spoilers until you watch it tomorrow!', 3),
    ],
  };

  final List<Map<String, dynamic>> slots = [];
  int _nextId = 5000;

  late final List<Map<String, dynamic>> notifications = [
    {'id': 1, 'type': 'review_submitted', 'title': 'New video review', 'message': 'Maya posted a review of Midnight Ferry.', 'session_id': 101, 'group_id': 1, 'is_read': 0, 'created_at': _iso(_now.subtract(const Duration(hours: 26)))},
    {'id': 2, 'type': 'pending_member', 'title': 'Join request', 'message': 'Sam wants to join Family Movie Sundays.', 'session_id': null, 'group_id': 3, 'is_read': 0, 'created_at': _iso(_now.subtract(const Duration(hours: 5)))},
    {'id': 3, 'type': 'movie_selected', 'title': 'The wheel picked a movie', 'message': 'Friday Night Picks is watching Midnight Ferry.', 'session_id': 101, 'group_id': 1, 'is_read': 1, 'created_at': _iso(_now.subtract(const Duration(days: 2)))},
  ];

  final List<Map<String, dynamic>> pending = [
    {'id': 1, 'group_id': 3, 'user_id': 6, 'username': 'sam'},
  ];

  static const _searchPool = [
    ['Starlight Diner', 2019], ['The Quiet Valley', 2021], ['Copper Kites', 2018], ['Rainbound', 2024], ['Night Market', 2022], ['Old Harbor Lights', 2017],
  ];

  static String _poster(String title) => '/demo/${title.toLowerCase().replaceAll(' ', '_')}.jpg';

  static String posterUrlFor(String title) => 'posters/${title.toLowerCase().replaceAll(' ', '_')}.jpg';

  static String _iso(DateTime d) => d.toUtc().toIso8601String();

  bool _watched(int sid, int uid) => (watch[sid]?[uid]?['has_watched'] ?? 0) == 1 || (ratings[sid]?.containsKey(uid) ?? false) ||
      sessions[sid]?['status'] == 'closed' && (ratings[sid]?.containsKey(uid) ?? false);

  List<Map<String, dynamic>> _watchedList() {
    final out = <Map<String, dynamic>>[];
    for (final s in sessions.values) {
      final sid = s['id'] as int;
      if (s['selected_movie_id'] == null || !_watched(sid, meId)) continue;
      final pick = suggestions[sid]!.firstWhere((x) => x['id'] == s['selected_movie_id']);
      final r = ratings[sid]?[meId];
      out.add({
        'session_id': sid, 'group_id': s['group_id'], 'group_name': _group(s['group_id'] as int)['name'],
        'movie_title': pick['movie_title'], 'poster_path': pick['poster_path'], 'release_year': pick['release_year'], 'tmdb_id': pick['tmdb_id'],
        'picked_by': pick['username'], 'watched_at': watch[sid]?[meId]?['personal_watch_date'] ?? s['deadline_date'] ?? s['scheduled_watch_time'] ?? s['created_at'],
        'stars': r?['stars'], 'review': r?['review'], 'has_video_review': (reviewed[sid] ?? {}).contains(meId),
      });
    }
    out.sort((a, b) => '${b['watched_at']}'.compareTo('${a['watched_at']}'));
    return out;
  }

  Map<String, dynamic> _clubPage(int gid) {
    final g = _group(gid);
    if (!(g['members'] as List).contains(meId)) throw _DemoError(403, 'Not a member of this group');
    final memberIds = [g['created_by'] as int, ...(g['members'] as List).cast<int>().where((u) => u != g['created_by'])];
    final a = _activeFor(gid);
    Map<String, dynamic>? active;
    if (a != null) {
      final j = _sessionJson(a);
      final sid = a['id'] as int;
      final pick = a['selected_movie_id'] == null ? null : suggestions[sid]!.firstWhere((x) => x['id'] == a['selected_movie_id']);
      active = {
        ...j,
        'picked_by': pick?['username'],
        'watched_count': (watch[sid] ?? {}).values.where((v) => v['has_watched'] == 1).length,
        'suggestion_count': suggestions[sid]!.length,
        'voter_count': slots.where((x) => x['session_id'] == sid).expand((x) => x['votes'] as Set<int>).toSet().length,
        'slots': a['status'] == 'voting' ? slots.where((x) => x['session_id'] == sid).map((x) => {
              'id': x['id'], 'proposed_time': x['proposed_time'], 'vote_count': (x['votes'] as Set<int>).length,
              'my_vote': (x['votes'] as Set<int>).contains(meId) ? 1 : 0, 'voters': [for (final u in x['votes'] as Set<int>) users[u]],
            }).toList() : [],
      };
    }
    final history = sessions.values
        .where((s) => s['group_id'] == gid && s['id'] != a?['id'] && s['selected_movie_id'] != null)
        .toList()
      ..sort((x, y) => '${y['created_at']}'.compareTo('${x['created_at']}'));
    final year = (_year()['clubs'] as List).cast<Map<String, dynamic>>().firstWhere((c) => c['group_id'] == gid);
    return {
      'group': {
        'id': gid, 'name': g['name'], 'layout': g['club_layout'] ?? 'poster', 'default_watch_model': g['default_watch_model'],
        'is_leader': g['created_by'] == meId ? 1 : 0, 'invite_code': g['invite_code'], 'invite_url': _inviteUrl(g['invite_code'] as String),
        'leader': users[g['created_by']], 'member_count': memberIds.length, 'created_at': _iso(_now.subtract(const Duration(days: 280))),
      },
      'members': [for (final u in memberIds) {'id': u, 'username': users[u]}],
      'active': active,
      'history': history.map((s) {
        final sid = s['id'] as int;
        final pick = suggestions[sid]!.firstWhere((x) => x['id'] == s['selected_movie_id']);
        final r = ratings[sid] ?? {};
        final canRead = _watched(sid, meId);
        final withText = r.entries.where((e) => (e.value['review'] ?? '').toString().isNotEmpty).toList()
          ..sort((x, y) => (y.value['stars'] as int).compareTo(x.value['stars'] as int));
        return {
          'session_id': sid, 'status': s['status'], 'movie_title': pick['movie_title'], 'poster_path': pick['poster_path'],
          'picked_by': pick['username'], 'watched_on': s['scheduled_watch_time'] ?? s['deadline_date'] ?? s['created_at'],
          'average': r.isEmpty ? null : (r.values.fold<int>(0, (t, x) => t + (x['stars'] as int)) / r.length * 10).round() / 10,
          'rating_count': r.length,
          'top_review': !canRead || withText.isEmpty ? null : {'username': users[withText.first.key], 'stars': withText.first.value['stars'], 'text': withText.first.value['review']},
        };
      }).toList(),
      'year': {'year': DateTime.now().year, ...year},
    };
  }

  Map<String, dynamic> _year() {
    final w = _watchedList();
    final rated = w.where((x) => x['stars'] != null).toList();
    double? avg(Iterable<num> l) => l.isEmpty ? null : (l.fold<num>(0, (t, x) => t + x) / l.length * 10).round() / 10;
    final mine = groups.where((g) => (g['members'] as List).contains(meId)).toList();
    return {
      'year': DateTime.now().year,
      'watched_count': w.length,
      'average_rating': avg(rated.map((x) => x['stars'] as int)),
      'picks': sessions.values.where((s) => s['selected_movie_id'] != null && suggestions[s['id']]!.any((x) => x['id'] == s['selected_movie_id'] && x['user_id'] == meId)).length,
      'top_rated': ([...rated]..sort((a, b) => (b['stars'] as int).compareTo(a['stars'] as int))).take(3).toList(),
      'clubs': mine.map((g) {
        final nights = sessions.values.where((s) => s['group_id'] == g['id'] && s['selected_movie_id'] != null && s['status'] != 'voting').toList();
        final byPicker = <String, List<double>>{};
        String? top;
        double topAvg = 0;
        final avgs = <double>[];
        for (final s in nights) {
          final r = ratings[s['id']] ?? {};
          if (r.isEmpty) continue;
          final a = r.values.fold<int>(0, (t, x) => t + (x['stars'] as int)) / r.length;
          avgs.add(a);
          final pick = suggestions[s['id']]!.firstWhere((x) => x['id'] == s['selected_movie_id']);
          (byPicker[pick['username'] as String] ??= []).add(a);
          if (a > topAvg) {
            topAvg = a;
            top = pick['movie_title'] as String;
          }
        }
        final best = byPicker.entries.map((e) => {'username': e.key, 'average': avg(e.value), 'picks': e.value.length}).toList()
          ..sort((a, b) => (b['average'] as double).compareTo(a['average'] as double));
        return {
          'group_id': g['id'], 'name': g['name'], 'movies': nights.length, 'average': avg(avgs),
          'best_picker': best.isEmpty ? null : best.first,
          'top_movie': top == null ? null : {'title': top, 'average': (topAvg * 10).round() / 10},
        };
      }).toList(),
    };
  }

  Map<String, dynamic> _sug(int id, int userId, String title, int year, int tmdb) =>
      {'id': id, 'user_id': userId, 'username': users[userId], 'movie_title': title, 'release_year': '$year', 'tmdb_id': tmdb, 'poster_path': _poster(title)};

  Map<String, dynamic> _msg(int id, int userId, String text, int hoursAgo) => {
        'id': id, 'user_id': userId, 'username': users[userId], 'message_type': 'text', 'content': text, 'video_url': null, 'is_review': 0,
        'created_at': _iso(_now.subtract(Duration(hours: hoursAgo))),
      };

  // A sample video or voice review in the chat. The clips ship with the web demo under assets/demo/.
  Map<String, dynamic> _review(int id, int userId, int clip, int hoursAgo, String said, {bool voice = false}) => {
        ..._msg(id, userId, '', hoursAgo),
        'message_type': voice ? 'voice' : 'video',
        'review_kind': voice ? 'voice' : 'video',
        'video_url': Uri.base.resolve(voice ? 'assets/demo/voice1.m4a' : 'assets/demo/review$clip.mp4').toString(),
        'is_review': 1,
        'review_id': clip,
        'captions': 'WEBVTT\n\n00:00.000 --> 00:06.000\n$said\n',
        'captions_status': 'done',
      };

  Map<String, dynamic> _group(int id) => groups.firstWhere((g) => g['id'] == id);

  Map<String, dynamic>? _activeFor(int groupId) {
    for (final s in sessions.values) {
      if (s['group_id'] == groupId && s['status'] != 'closed') return s;
    }
    return null;
  }

  Map<String, dynamic>? _selected(Map<String, dynamic> s) {
    final id = s['selected_movie_id'];
    if (id == null) return null;
    return suggestions[s['id']]!.firstWhere((x) => x['id'] == id);
  }

  Map<String, dynamic> _sessionJson(Map<String, dynamic> s) {
    final g = _group(s['group_id'] as int);
    final pick = _selected(s);
    final id = s['id'] as int;
    final mine = watch[id]?[meId];
    final reviews = reviewed[id] ?? <int>{};
    return {
      ...s,
      'group_name': g['name'],
      'selected_movie_title': pick?['movie_title'],
      'poster_path': pick?['poster_path'],
      'tmdb_id': pick?['tmdb_id'],
      'release_year': pick?['release_year'],
      'overview': pick == null ? null : _overview(pick['movie_title'] as String),
      'is_leader': g['created_by'] == meId ? 1 : 0,
      'member_count': (g['members'] as List).length,
      'review_count': reviews.length,
      'can_respin': g['created_by'] == meId && reviews.isEmpty && (ratings[id] ?? {}).isEmpty && (s['status'] == 'watching' || s['status'] == 'voting'),
      'can_veto': !(vetoes[id] ?? {}).containsKey(meId) && reviews.isEmpty && (ratings[id] ?? {}).isEmpty &&
          (s['status'] == 'watching' || s['status'] == 'voting') && _wheelLeft(id).isNotEmpty,
      'vetoes': [
        for (final e in (vetoes[id] ?? <int, int>{}).entries)
          {'user_id': e.key, 'username': users[e.key], 'movie_title': suggestions[id]!.firstWhere((x) => x['id'] == e.value)['movie_title']}
      ],
      'me': {
        'has_suggested': suggestions[id]!.any((x) => x['user_id'] == meId),
        'has_watched': (mine?['has_watched'] ?? 0) == 1,
        'personal_watch_date': mine?['personal_watch_date'],
        'has_reviewed': reviews.contains(meId),
        'used_veto': (vetoes[id] ?? {}).containsKey(meId),
      },
    };
  }

  String _overview(String title) =>
      'A made-up film for this demo. $title follows a small group of strangers whose plans change over one long night, and nobody agrees on what really happened.';

  http.Client client() => MockClient((req) async {
        await Future<void>.delayed(Duration(milliseconds: 120 + _rand.nextInt(160)));
        try {
          Map<String, dynamic> body = {};
          if (req.body.trimLeft().startsWith('{')) {
            body = (json.decode(req.body) as Map).cast<String, dynamic>();
          }
          final out = _route(req.method, req.url.path.replaceFirst(RegExp(r'^.*?/api'), ''), req.url.queryParameters, body);
          return http.Response(json.encode(out), 200, headers: {'content-type': 'application/json; charset=utf-8'});
        } on _DemoError catch (e) {
          return http.Response(json.encode({'error': e.message}), e.status, headers: {'content-type': 'application/json'});
        }
      });

  dynamic _route(String method, String path, Map<String, String> q, Map<String, dynamic> body) {
    final seg = path.split('/').where((s) => s.isNotEmpty).toList();
    int n(int i) => int.parse(seg[i]);
    final extra = _extras(method, path, seg, q, body);
    if (!identical(extra, _none)) return extra;

    if (path == '/me/watched') return _watchedList();
    if (path == '/me/year') return _year();

    if (path == '/home') {
      final active = sessions.values.where((s) => s['status'] != 'closed').map((s) {
        final j = _sessionJson(s);
        final w = watch[s['id']] ?? {};
        return {
          'session_id': s['id'], 'group_id': s['group_id'], 'group_name': j['group_name'], 'status': s['status'], 'watch_model': s['watch_model'],
          'deadline_date': s['deadline_date'], 'movie_title': j['selected_movie_title'], 'poster_path': j['poster_path'], 'release_year': j['release_year'],
          'member_count': j['member_count'], 'watched_count': w.values.where((v) => v['has_watched'] == 1).length,
          'suggestion_count': suggestions[s['id']]!.length, 'me_watched': (w[meId]?['has_watched'] ?? 0) == 1,
        };
      }).toList();
      final recent = sessions.values.where((s) => s['status'] == 'closed').map((s) {
        final j = _sessionJson(s);
        return {'session_id': s['id'], 'group_id': s['group_id'], 'group_name': j['group_name'], 'status': 'closed', 'movie_title': j['selected_movie_title'], 'poster_path': j['poster_path'], 'created_at': s['created_at']};
      }).toList();
      return {'active': active, 'recent': recent};
    }

    if (seg.isNotEmpty && seg[0] == 'groups') {
      if (seg.length == 1 && method == 'GET') {
        return groups.where((g) => (g['members'] as List).contains(meId)).map((g) {
          final a = _activeFor(g['id'] as int);
          return {
            ...g, 'members': null, 'invite_url': _inviteUrl(g['invite_code'] as String), 'is_leader': g['created_by'] == meId ? 1 : 0, 'member_count': (g['members'] as List).length,
            'pending_count': pending.where((p) => p['group_id'] == g['id']).length, 'active_session_id': a?['id'],
          };
        }).toList();
      }
      if (seg.length == 1 && method == 'POST') {
        final id = groups.length + 1;
        final code = 'dEmo${1000 + id}Xq';
        groups.add({'id': id, 'name': body['name'] ?? 'New club', 'created_by': meId, 'invite_code': code, 'default_watch_model': body['watchModel'] ?? 'solo', 'members': [meId],
          'club_layout': body['layout'] == 'stubs' ? 'stubs' : 'poster'});
        return {'id': id, 'name': body['name'] ?? 'New club', 'created_by': meId, 'invite_code': code, 'invite_url': _inviteUrl(code),
          'default_watch_model': body['watchModel'] ?? 'solo', 'is_leader': 1, 'member_count': 1};
      }
      if (seg.length >= 2 && seg[1] == 'join') {
        final code = _norm(seg.sublist(2).join('/'));
        final g = groups.where((x) => x['invite_code'] == code).firstOrNull ?? (throw _DemoError(404, 'This invite link does not work any more. The leader may have made a new one.'));
        if ((g['members'] as List).contains(meId)) throw _DemoError(400, 'Already a member of this group');
        if (pending.any((p) => p['group_id'] == g['id'] && p['user_id'] == meId)) throw _DemoError(409, 'Your request is already waiting for approval');
        pending.add({'id': _nextId++, 'group_id': g['id'], 'user_id': meId, 'username': users[meId]});
        return {'message': 'Join request sent. Waiting for approval.', 'groupName': g['name']};
      }
      final gid = n(1);
      if (seg.length == 3 && seg[2] == 'page') return _clubPage(gid);
      if (seg.length == 3 && seg[2] == 'layout') {
        final g = _group(gid);
        if (g['created_by'] != meId) throw _DemoError(403, 'Only the group leader can do that');
        if (body['layout'] != 'poster' && body['layout'] != 'stubs') throw _DemoError(400, 'Layout must be poster or stubs');
        g['club_layout'] = body['layout'];
        return {'layout': body['layout']};
      }
      if (seg.length == 3 && seg[2] == 'pending') return pending.where((p) => p['group_id'] == gid).toList();
      if (seg.length == 5 && seg[2] == 'pending') {
        final p = pending.firstWhere((x) => x['id'] == n(3));
        pending.remove(p);
        if (seg[4] == 'approve') (_group(gid)['members'] as List).add(p['user_id']);
        return {'ok': true};
      }
      if (seg.length == 3 && seg[2] == 'mute') return {'muted': 0};
      if (seg.length == 3 && seg[2] == 'invite-code') {
        final g = _group(gid);
        if (g['created_by'] != meId) throw _DemoError(403, 'Only the group leader can do that');
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
        final code = List.generate(10, (_) => chars[_rand.nextInt(chars.length)]).join();
        g['invite_code'] = code;
        return {'invite_code': code, 'invite_url': _inviteUrl(code)};
      }
    }

    if (seg.length == 2 && seg[0] == 'invites') {
      final code = _norm(seg[1]);
      final g = groups.where((x) => x['invite_code'] == code).firstOrNull ??
          (throw _DemoError(404, 'This invite link does not work any more. The leader may have made a new one.'));
      final a = _activeFor(g['id'] as int);
      final pick = a == null ? null : _selected(a);
      return {
        'group_id': g['id'], 'name': g['name'], 'leader': users[g['created_by']], 'member_count': (g['members'] as List).length,
        'watch_model': g['default_watch_model'], 'movie_title': pick?['movie_title'], 'poster_path': pick?['poster_path'], 'invite_code': code,
        'is_member': (g['members'] as List).contains(meId), 'is_pending': pending.any((p) => p['group_id'] == g['id'] && p['user_id'] == meId),
      };
    }

    if (seg.isNotEmpty && seg[0] == 'sessions') {
      if (seg.length == 1 && method == 'POST') {
        final gid = body['groupId'] as int;
        if (_activeFor(gid) != null) throw _DemoError(409, 'This club already has a movie night running.');
        if ((_group(gid)['members'] as List).length < 2) throw _DemoError(400, 'A movie night needs at least 2 members.');
        final id = 200 + sessions.length;
        sessions[id] = {'id': id, 'group_id': gid, 'status': 'collecting_suggestions', 'watch_model': body['watchModel'] ?? _group(gid)['default_watch_model'],
          'deadline_duration': body['deadlineDuration'] ?? 7, 'deadline_date': null, 'scheduled_watch_time': null, 'selected_movie_id': null, 'created_at': _iso(DateTime.now())};
        suggestions[id] = [];
        return {'id': id};
      }
      final sid = n(1);
      final s = sessions[sid] ?? (throw _DemoError(404, 'Movie night not found'));
      final action = seg.length > 2 ? seg.sublist(2).join('/') : '';
      switch (action) {
        case '':
          return _sessionJson(s);
        case 'watch-mode':
          s['watch_model'] = body['watchModel'];
          return {'ok': true};
        case 'suggestions':
          if (method == 'GET') return suggestions[sid];
          if (suggestions[sid]!.any((x) => x['user_id'] == meId)) throw _DemoError(409, 'You already suggested a movie.');
          if (_clubWatchedTmdb(s['group_id'] as int, sid).contains(body['tmdbId'])) {
            throw _DemoError(409, 'Your club has already watched that one. Pick something new.');
          }
          final m = _sug(_nextId++, meId, body['movieTitle'] as String, int.tryParse('${body['releaseYear']}') ?? 2024, body['tmdbId'] as int);
          suggestions[sid]!.add(m);
          return m;
        case 'veto':
          if ((vetoes[sid] ?? {}).containsKey(meId)) throw _DemoError(409, 'You already used your veto for this movie night');
          if (_wheelLeft(sid).isEmpty) throw _DemoError(400, 'There are no other suggestions left on the wheel');
          (vetoes[sid] ??= {})[meId] = s['selected_movie_id'] as int;
          final left = _wheelLeft(sid);
          final next = left[_rand.nextInt(left.length)];
          s['selected_movie_id'] = next['id'];
          watch[sid] = {for (final u in _group(s['group_id'] as int)['members'] as List) u as int: {'has_watched': 0, 'personal_watch_date': null}};
          slots.removeWhere((x) => x['session_id'] == sid);
          final out = (vetoes[sid] ?? {}).values.toSet();
          return {'selectedMovie': next, 'candidates': suggestions[sid]!.where((x) => !out.contains(x['id'])).toList()};
        case 'select-movie':
        case 'respin':
          final list = suggestions[sid]!;
          if (list.length < 2) throw _DemoError(400, 'The wheel needs at least 2 suggestions.');
          final pool = action == 'respin' ? list.where((x) => x['id'] != s['selected_movie_id']).toList() : list;
          final pick = pool[_rand.nextInt(pool.length)];
          s['selected_movie_id'] = pick['id'];
          if (s['watch_model'] == 'party') {
            s['status'] = 'voting';
          } else {
            s['status'] = 'watching';
            s['deadline_date'] = _iso(DateTime.now().add(Duration(days: s['deadline_duration'] as int)));
          }
          watch[sid] = {for (final u in _group(s['group_id'] as int)['members'] as List) u as int: {'has_watched': 0, 'personal_watch_date': null}};
          return {'selectedMovie': pick, 'candidates': list};
        case 'watch-status':
          final g = _group(s['group_id'] as int);
          return (g['members'] as List).map((u) {
            final w = watch[sid]?[u] ?? {};
            return {'user_id': u, 'username': users[u], 'has_watched': w['has_watched'] ?? 0, 'personal_watch_date': w['personal_watch_date'], 'has_reviewed': (reviewed[sid] ?? {}).contains(u) ? 1 : 0};
          }).toList();
        case 'watch-date':
          (watch[sid] ??= {})[meId] = {...?watch[sid]?[meId], 'personal_watch_date': body['watchDate']};
          return {'ok': true};
        case 'mark-watched':
          (watch[sid] ??= {})[meId] = {...?watch[sid]?[meId], 'has_watched': 1};
          return {'ok': true};
        case 'rating':
          final stars = body['stars'];
          if (stars is! int || stars < 1 || stars > 5) throw _DemoError(400, 'Pick 1 to 5 stars');
          final review = '${body['review'] ?? ''}'.trim();
          (ratings[sid] ??= {})[meId] = {'stars': stars, 'review': review.isEmpty ? null : review};
          (watch[sid] ??= {})[meId] = {...?watch[sid]?[meId], 'has_watched': 1};
          return {'stars': stars, 'review': review.isEmpty ? null : review};
        case 'ratings':
          final r = ratings[sid] ?? {};
          final canRead = _watched(sid, meId);
          final avg = r.isEmpty ? null : (r.values.fold<int>(0, (t, x) => t + (x['stars'] as int)) / r.length * 10).round() / 10;
          return {
            'average': avg, 'count': r.length, 'locked': !canRead,
            'mine': r[meId],
            'ratings': r.entries.map((e) => {'user_id': e.key, 'username': users[e.key], 'stars': e.value['stars'],
              'review': canRead || e.key == meId ? e.value['review'] : null}).toList(),
          };
        case 'vote-slots':
          if (method == 'POST') {
            for (final t in body['proposedTimes'] as List) {
              slots.add({'id': _nextId++, 'session_id': sid, 'proposed_time': t, 'votes': <int>{}});
            }
            return {'ok': true};
          }
          return slots.where((x) => x['session_id'] == sid).map((x) {
            final v = x['votes'] as Set<int>;
            return {'id': x['id'], 'proposed_time': x['proposed_time'], 'vote_count': v.length, 'my_vote': v.contains(meId) ? 1 : 0, 'voters': v.map((u) => users[u]).toList()};
          }).toList();
        case 'vote':
          final ids = (body['slotIds'] as List).cast<int>();
          for (final x in slots.where((x) => x['session_id'] == sid)) {
            final v = x['votes'] as Set<int>;
            ids.contains(x['id']) ? v.add(meId) : v.remove(meId);
          }
          return {'ok': true};
        case 'finalize-vote':
          final mine = slots.where((x) => x['session_id'] == sid).toList();
          if (mine.isEmpty) throw _DemoError(400, 'Add a time first.');
          mine.sort((a, b) => (b['votes'] as Set).length.compareTo((a['votes'] as Set).length));
          s['scheduled_watch_time'] = mine.first['proposed_time'];
          s['status'] = 'watching';
          return {'ok': true};
        case 'reviews':
          if (method == 'POST') throw _DemoError(400, 'Video reviews are turned off in the demo.');
          final done = reviewed[sid] ?? {};
          return {'locked': !done.contains(meId), 'reviews': <Map>[], 'review_count': done.length};
        case 'chat':
          final done = (reviewed[sid] ?? {}).contains(meId);
          if (method == 'POST') {
            if (!done) throw _DemoError(403, 'Post your review to open the chat.');
            final m = {..._msg(_nextId++, meId, '${body['content'] ?? ''}', 0), 'created_at': _iso(DateTime.now())};
            (chat[sid] ??= []).add(m);
            return {'data': m};
          }
          final after = int.tryParse(q['after'] ?? '0') ?? 0;
          return {'locked': !done, 'messages': done ? (chat[sid] ?? []).where((m) => (m['id'] as int) > after).toList() : []};
        case 'extend-deadline':
          final d = DateTime.parse(s['deadline_date'] as String).add(Duration(days: body['days'] as int));
          s['deadline_date'] = _iso(d);
          return {'deadline_date': s['deadline_date']};
        case 'close':
          s['status'] = 'closed';
          return {'ok': true};
        case 'calendar/google-url':
          return {'url': 'https://calendar.google.com/calendar/render'};
        case 'calendar/apple-url':
          return {'url': 'https://calendar.google.com/calendar/render', 'icsUrl': 'https://calendar.google.com/calendar/render'};
      }
    }

    if (seg.isNotEmpty && seg[0] == 'tmdb') {
      if (seg.length == 2 && seg[1] == 'search') {
        final term = (q['query'] ?? '').toLowerCase();
        final hits = _searchPool.where((m) => term.isEmpty || (m[0] as String).toLowerCase().contains(term)).toList();
        final list = hits.isEmpty ? _searchPool : hits;
        return [
          for (var i = 0; i < list.length; i++)
            {'id': 92000 + i, 'title': list[i][0], 'release_year': '${list[i][1]}', 'poster_path': _poster(list[i][0] as String), 'vote_average': 6.5 + i * 0.3, 'overview': _overview(list[i][0] as String)},
        ];
      }
      if (seg.length == 3) {
        final title = suggestions.values.expand((l) => l).firstWhere((x) => x['tmdb_id'] == n(2), orElse: () => {'movie_title': 'This movie'})['movie_title'];
        return {
          'backdrop_url': suggestions.values.any((l) => l.any((x) => x['tmdb_id'] == n(2))) ? posterUrlFor(title) : null,
          'tagline': 'Some nights do not end where they started.',
          'overview': _overview(title as String),
          'runtime': 118, 'vote_average': 7.4, 'release_date': '2024-03-08',
          'genres': [{'name': 'Thriller'}, {'name': 'Mystery'}],
          'cast': [
            {'name': 'Ava Moreno', 'character': 'June', 'profile_path': null},
            {'name': 'Theo Lindqvist', 'character': 'The ferryman', 'profile_path': null},
            {'name': 'Priya Raman', 'character': 'Detective Hale', 'profile_path': null},
          ],
          'crew': [{'name': 'Lena Ortiz', 'job': 'Director'}, {'name': 'Sam Okafor', 'job': 'Writer'}],
          'trailer': null,
        };
      }
      if (seg.length == 4 && seg[3] == 'providers') {
        // Made-up services, as the films are made up; shaped like the server's Watchmode answer
        return {
          'source': 'watchmode',
          'region': 'US',
          'flatrate': [
            {'name': 'Reelflix', 'web_url': null, 'formats': ['HD', '4K'], 'price': null},
            {'name': 'StreamBox', 'web_url': null, 'formats': ['HD'], 'price': null},
          ],
          'free': [
            {'name': 'Open Cinema', 'web_url': null, 'formats': ['SD'], 'price': null},
          ],
          'rent': [
            {'name': 'Corner Video', 'web_url': null, 'formats': ['HD'], 'price': 3.99},
          ],
          'buy': [
            {'name': 'Corner Video', 'web_url': null, 'formats': ['HD'], 'price': 14.99},
          ],
        };
      }
      if (seg.length == 4) return null;
    }

    if (seg.isNotEmpty && seg[0] == 'notifications') {
      if (seg.length == 1) return notifications;
      if (seg.length == 2 && seg[1] == 'unread-count') return {'count': notifications.where((x) => x['is_read'] == 0).length};
      if (seg.length == 2 && seg[1] == 'read-all') {
        for (final x in notifications) {
          x['is_read'] = 1;
        }
        return {'ok': true};
      }
      if (seg.length == 3) {
        notifications.firstWhere((x) => x['id'] == n(1))['is_read'] = 1;
        return {'ok': true};
      }
    }
    if (path == '/notification-preferences') {
      if (method == 'POST') return {'ok': true};
      return [
        for (final t in ['movie_selected', 'user_watched', 'review_submitted', 'chat_message', 'deadline_warning', 'missing_review', 'voting_opened', 'watch_time_selected'])
          {'notification_type': t, 'enabled': 1},
      ];
    }
    throw _DemoError(404, 'Not in the demo');
  }

  // ---------- newer features: profile, tastes, safety, club extras, night extras ----------
  static const _none = Object();

  late final Map<String, dynamic> account = {
    'id': meId, 'username': 'Ruben', 'email': 'demo@example.com', 'name': 'Ruben', 'real_name': '', 'show_real_name': false,
    'avatar': {'kind': 'preset', 'id': 'clapper'}, 'profile_visibility': 'club',
    'all_time': {
      'movie': {'tmdb_id': 91010, 'title': 'Northbound', 'poster_path': _poster('Northbound'), 'release_year': '2020'},
      'director': {'id': 7001, 'name': 'Lena Ortiz'},
      'favorite_genres': [53, 9648, 35],
      'avoid_genres': [27],
    },
  };
  late final List<Map<String, dynamic>> favorites = [
    for (final t in ['Northbound', 'Night Market', 'Midnight Ferry']) {'tmdb_id': 91000 + t.length, 'title': t, 'poster_path': _poster(t), 'release_year': '2022'},
  ];
  late final List<Map<String, dynamic>> watchlist = [
    {'tmdb_id': 92001, 'title': 'Copper Kites', 'poster_path': _poster('Copper Kites'), 'release_year': '2018', 'source': 'reel'},
    {'tmdb_id': 92003, 'title': 'Rainbound', 'poster_path': _poster('Rainbound'), 'release_year': '2024', 'source': 'letterboxd'},
  ];
  final Set<int> blocks = {};
  final Map<int, Map<int, double>> predictions = {101: {2: 4.5, 3: 4.0}};
  final Map<int, Map<String, dynamic>> hotTakes = {101: {'question': 'Better than the trailer made it look?', 'option_a': 'Better', 'option_b': 'Worse'}};
  final Map<int, Map<int, String>> hotVotes = {101: {2: 'a', 3: 'a'}};
  final Map<int, String> playAt = {};
  Map<String, dynamic>? clubTheme;

  Map<String, dynamic> _avatarFor(int uid) => uid == meId
      ? Map<String, dynamic>.from(account['avatar'] as Map)
      : {'kind': 'preset', 'id': ['popcorn', 'reel', 'ticket', 'camera', 'glasses', 'star', 'chair'][uid % 7]};

  dynamic _extras(String method, String path, List<String> seg, Map<String, String> q, Map<String, dynamic> body) {
    if (path == '/auth/me') return account;
    if (path == '/me/name') {
      account['real_name'] = '${body['realName'] ?? ''}'.trim();
      account['show_real_name'] = body['showRealName'] == true && (account['real_name'] as String).isNotEmpty;
      account['name'] = account['show_real_name'] == true ? account['real_name'] : account['username'];
      return account;
    }
    if (path == '/me/tastes') {
      final at = account['all_time'] as Map<String, dynamic>;
      if (body.containsKey('movie')) at['movie'] = body['movie'];
      if (body.containsKey('director')) at['director'] = body['director'];
      if (body.containsKey('favoriteGenres')) at['favorite_genres'] = body['favoriteGenres'] ?? [];
      if (body.containsKey('avoidGenres')) at['avoid_genres'] = body['avoidGenres'] ?? [];
      return at;
    }
    if (path == '/me/avatar') {
      if (method == 'DELETE') {
        account['avatar'] = null;
      } else if (method == 'PUT') {
        account['avatar'] = {'kind': 'preset', 'id': body['preset']};
      } else {
        throw _DemoError(400, 'Photo uploads are turned off in the demo. Pick a movie avatar instead.');
      }
      return {'avatar': account['avatar']};
    }
    if (path == '/me/visibility') {
      account['profile_visibility'] = body['visibility'];
      return {'visibility': body['visibility']};
    }
    if (path == '/me/favorites') {
      favorites
        ..clear()
        ..addAll([for (final f in body['favorites'] as List) {'tmdb_id': f['tmdbId'], 'title': f['title'], 'poster_path': f['posterPath'], 'release_year': f['releaseYear']}]);
      return favorites;
    }
    if (seg.length >= 2 && seg[0] == 'me' && seg[1] == 'watchlist') {
      if (method == 'POST') {
        watchlist.insert(0, {'tmdb_id': body['tmdbId'], 'title': body['title'], 'poster_path': body['posterPath'], 'release_year': body['releaseYear'], 'source': 'reel'});
      }
      if (method == 'DELETE') watchlist.removeWhere((w) => '${w['tmdb_id']}' == seg[2]);
      return watchlist;
    }
    if (seg.length >= 2 && seg[0] == 'me' && seg[1] == 'blocks') {
      if (method == 'POST') blocks.add(body['userId'] as int);
      if (method == 'DELETE') blocks.remove(int.parse(seg[2]));
      return [for (final b in blocks) {'user_id': b, 'username': users[b], 'avatar': _avatarFor(b)}];
    }
    if (path == '/me/password') throw _DemoError(400, 'Passwords are not used in the demo.');
    if (path == '/me/logout-all') return {'message': 'Signed out on every device'};
    if (path == '/me/export') return {'exported_at': _iso(DateTime.now()), 'account': account, 'note': 'Demo data only'};
    if (path == '/me' && method == 'DELETE') throw _DemoError(400, "Accounts can't be deleted in the demo.");
    if (path == '/feedback') return {'message': 'Thanks! Your feedback was sent.'};
    if (path == '/reports') return {'message': 'Thanks. The club leader will take a look.'};
    if (path == '/me/profile') {
      final mine = [for (final e in ratings.entries) if (e.value.containsKey(meId)) e.value[meId]!['stars'] as int];
      return {
        'all_time': account['all_time'],
        'favorites': favorites,
        'stats': {
          'watched': mine.length,
          'average_rating': mine.isEmpty ? null : (mine.reduce((a, b) => a + b) / mine.length * 10).round() / 10,
          'favorite_genres': [{'id': 53, 'name': 'Thriller', 'count': 3}, {'id': 35, 'name': 'Comedy', 'count': 2}],
          'top_director': {'name': 'Lena Ortiz', 'count': 2},
        },
        'taste_match': [
          {'user_id': 3, 'username': 'Maya', 'match': 88, 'shared': 4},
          {'user_id': 2, 'username': 'Devon', 'match': 75, 'shared': 3},
        ],
        'taste_match_min': 3,
        'badges': [
          {'id': 'first_spin', 'name': 'First Spin', 'description': 'Suggested a movie for your first movie night', 'earned': true},
          {'id': 'lucky_pick', 'name': 'Lucky Pick', 'description': 'The wheel landed on your suggestion', 'earned': true},
          {'id': 'movies_10', 'name': '10 Movies', 'description': 'Watched 10 movies with your clubs', 'earned': false},
          {'id': 'critic', 'name': 'Critic', 'description': 'Wrote 5 reviews', 'earned': true},
          {'id': 'horror_month', 'name': 'Survived a Horror Month', 'description': 'Watched every movie in a horror themed month', 'earned': false},
          {'id': 'movies_50', 'name': '50 Movies', 'description': 'Watched 50 movies with your clubs', 'earned': false},
        ],
        'watchlist': watchlist,
        'letterboxd': {'watched': 214, 'rated': 160, 'watchlist': 1},
      };
    }
    if (seg.length == 2 && seg[0] == 'people') {
      final uid = users.entries.firstWhere((e) => e.value.toLowerCase() == seg[1].toLowerCase(), orElse: () => const MapEntry(0, '')).key;
      if (uid == 0) throw _DemoError(404, 'Profile not found');
      return {
        'user_id': uid, 'username': users[uid], 'avatar': _avatarFor(uid), 'all_time': {'movie': null, 'director': null, 'favorite_genres': [35, 18]},
        'favorites': favorites.take(2).toList(), 'watched': 6,
        'reviews': [
          for (final e in ratings.entries)
            if (e.value.containsKey(uid))
              {'movie_title': _selected(sessions[e.key]!)?['movie_title'], 'poster_path': _selected(sessions[e.key]!)?['poster_path'], 'stars': e.value[uid]!['stars'], 'review': e.value[uid]!['review']},
        ],
      };
    }
    if (seg.length == 2 && seg[0] == 'tmdb' && seg[1] == 'directors') {
      return [
        {'id': 7001, 'name': 'Lena Ortiz', 'known_for': ['Midnight Ferry', 'Northbound']},
        {'id': 7002, 'name': 'Sam Okafor', 'known_for': ['Low Tide']},
      ];
    }
    if (seg.length == 4 && seg[0] == 'tmdb' && seg[3] == 'trailer') {
      return {'kind': 'search', 'url': 'https://www.youtube.com/results?search_query=${Uri.encodeQueryComponent('${q['title'] ?? 'movie'} trailer')}'};
    }
    if (seg.length >= 3 && seg[0] == 'guest') {
      if (method == 'GET') return {'session_id': 101, 'club': 'Friday Night Picks', 'movie_title': 'Midnight Ferry', 'invited_by': 'Maya', 'status': 'joined'};
      return {'session_id': 101};
    }
    if (seg.length >= 3 && seg[0] == 'groups') {
      final gid = int.tryParse(seg[1]) ?? 0;
      final g = groups.where((x) => x['id'] == gid).firstOrNull;
      if (g == null) return _none;
      final leader = g['created_by'] == meId;
      switch (seg.sublist(2).join('/')) {
        case 'theme':
          if (!leader) throw _DemoError(403, 'Only the group leader can do that');
          if (body['kind'] == null) {
            g['theme'] = null;
            return {'theme': null};
          }
          final label = body['kind'] == 'genre'
              ? const {28: 'Action', 35: 'Comedy', 27: 'Horror', 53: 'Thriller', 18: 'Drama', 9648: 'Mystery', 878: 'Science Fiction', 10749: 'Romance'}[body['value']] ?? 'Genre Month'
              : body['kind'] == 'decade'
                  ? 'The ${body['value']}s'
                  : '${body['label']}';
          g['theme'] = {'kind': body['kind'], 'value': '${body['value']}', 'label': label, 'until': body['until'] ?? _iso(DateTime.now().add(const Duration(days: 20)))};
          return {'theme': g['theme']};
        case 'theme/suggestions':
          if (g['theme'] == null) return {'theme': null, 'movies': []};
          return {
            'theme': g['theme'],
            'movies': [for (final m in _searchPool) {'tmdb_id': 93000 + _searchPool.indexOf(m), 'title': m[0], 'release_year': '${m[1]}', 'poster_path': _poster(m[0] as String)}],
          };
        case 'leader':
          if (!leader) throw _DemoError(403, 'Only the group leader can do that');
          g['created_by'] = body['userId'];
          return {'leader': users[body['userId']]};
        case 'leave':
          if (leader && (g['members'] as List).length > 1) throw _DemoError(409, 'Hand leadership to another member first, then you can leave');
          (g['members'] as List).remove(meId);
          return {'left': true};
      }
      if (seg.length == 4 && seg[2] == 'members' && method == 'DELETE') {
        (g['members'] as List).remove(int.parse(seg[3]));
        return {'removed': true};
      }
      return _none;
    }
    if (seg.length == 2 && seg[0] == 'groups' && method == 'DELETE') {
      groups.removeWhere((x) => x['id'] == int.parse(seg[1]));
      return {'deleted': true};
    }
    if (seg.length >= 3 && seg[0] == 'sessions') {
      final sid = int.tryParse(seg[1]) ?? 0;
      final s = sessions[sid];
      if (s == null) return _none;
      final action = seg.sublist(2).join('/');
      final members = (_group(s['group_id'] as int)['members'] as List).cast<int>();
      switch (action) {
        case 'prediction':
          (predictions[sid] ??= {})[meId] = (body['guess'] as num).toDouble();
          return {'guess': body['guess']};
        case 'predictions':
          final p = predictions[sid] ?? {};
          final r = ratings[sid] ?? {};
          final avg = r.isEmpty ? null : (r.values.fold<int>(0, (t, x) => t + (x['stars'] as int)) / r.length * 10).round() / 10;
          final revealed = avg != null && (s['status'] == 'closed' || r.length >= members.length);
          final results = !revealed
              ? []
              : (p.entries.map((e) => {'user_id': e.key, 'username': users[e.key], 'guess': e.value, 'off_by': ((e.value - avg).abs() * 10).round() / 10}).toList()
                ..sort((a, b) => (a['off_by'] as num).compareTo(b['off_by'] as num)));
          if (results.isNotEmpty) {
            final best = results.first['off_by'];
            for (final x in results) {
              x['winner'] = x['off_by'] == best;
            }
          }
          return {
            'mine': p[meId], 'can_guess': s['selected_movie_id'] != null && (s['status'] == 'watching' || s['status'] == 'voting') && !_watched(sid, meId),
            'guesses': p.length, 'revealed': revealed, 'average': revealed ? avg : null, 'results': results,
          };
        case 'hot-take':
          if (!(reviewed[sid] ?? {}).contains(meId)) return {'locked': true, 'presets': []};
          if (method == 'PUT') {
            hotTakes[sid] = {'question': body['question'], 'option_a': body['optionA'] ?? 'Yes', 'option_b': body['optionB'] ?? 'No'};
            return hotTakes[sid];
          }
          final t = hotTakes[sid];
          if (t == null) {
            return {'locked': false, 'take': null, 'presets': [
              {'question': 'Better than the book?', 'option_a': 'Yes', 'option_b': 'No'},
              {'question': 'Would you watch it again?', 'option_a': 'Yes', 'option_b': 'No'},
              {'question': 'Did the ending work?', 'option_a': 'Yes', 'option_b': 'No'},
            ]};
          }
          final v = hotVotes[sid] ?? {};
          final mine = v[meId];
          return {
            'locked': false, 'take': t, 'mine': mine, 'votes': v.length,
            'results': mine == null ? null : {'a': v.values.where((x) => x == 'a').length, 'b': v.values.where((x) => x == 'b').length},
          };
        case 'hot-take/vote':
          (hotVotes[sid] ??= {})[meId] = '${body['choice']}';
          return {'choice': body['choice']};
        case 'play-together':
          if (method == 'POST') {
            if (s['watch_model'] != 'party' || s['status'] != 'watching') throw _DemoError(409, 'Press Play Together is for Party Mode nights once the time is set');
            playAt[sid] = _iso(DateTime.now().add(const Duration(seconds: 10)));
          }
          final at = playAt[sid];
          final live = at != null && DateTime.parse(at).isAfter(DateTime.now().subtract(const Duration(seconds: 60)));
          return {'play_at': live ? at : null, 'started_by': live ? users[meId] : null, 'server_now': _iso(DateTime.now())};
        case 'guest-pass':
          return {'code': 'demoGuestPass_0123456789ab', 'url': 'https://reelsociety.example/guest/demoGuestPass_0123456789ab', 'expires_at': _iso(DateTime.now().add(const Duration(days: 14)))};
        case 'guests':
          return [];
      }
      if (seg.length == 4 && seg[2] == 'chat' && method == 'DELETE') {
        chat[sid]?.removeWhere((m) => '${m['id']}' == seg[3]);
        return {'removed': true};
      }
      if (seg.length >= 4 && seg[2] == 'reviews' && (method == 'DELETE' || method == 'PUT')) {
        throw _DemoError(400, 'Video reviews are turned off in the demo.');
      }
      if (seg.length == 4 && seg[2] == 'guests' && method == 'DELETE') return {'ok': true};
    }
    return _none;
  }
}

class _DemoError implements Exception {
  final int status;
  final String message;
  _DemoError(this.status, this.message);
}
