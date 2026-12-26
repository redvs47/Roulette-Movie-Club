import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../i18n/i18n.dart';
import 'package:http_parser/http_parser.dart';

import '../config/app_config.dart';
import '../models/models.dart';
import '../util/session_logic.dart';

class ApiException implements Exception {
  final String message;
  final int? statusCode;

  ApiException(this.message, [this.statusCode]);

  @override
  String toString() => message;
}

/// Talks to the backend. The token comes from [tokenProvider] so the same
/// instance follows logins and logouts. [onUnauthorized] fires on a 401.
class ApiService {
  final http.Client _client;
  final String Function() _baseUrl;
  final String? Function() tokenProvider;
  void Function()? onUnauthorized;

  ApiService({
    http.Client? client,
    String? baseUrl,
    required this.tokenProvider,
    this.onUnauthorized,
  })  : _client = client ?? http.Client(),
        _baseUrl = (() => baseUrl ?? AppConfig.baseUrl);

  String get baseUrl => _baseUrl();

  /// Absolute URL for a signed video path like /media/videos/x.mp4?t=...
  static String mediaUrl(String path, {String? origin}) {
    if (RegExp(r'^[a-z][a-z0-9+.-]*:', caseSensitive: false).hasMatch(path)) return path; // already a full address
    return '${origin ?? AppConfig.apiOrigin}$path';
  }

  Map<String, String> _headers({bool json = true}) {
    final token = tokenProvider();
    return {
      if (json) 'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
      // Movie details come back in Spanish where TMDB has them
      'Accept-Language': I18n.lang,
    };
  }

  Uri _uri(String path, [Map<String, String>? query]) =>
      Uri.parse('$baseUrl$path').replace(queryParameters: query == null || query.isEmpty ? null : query);

  dynamic _decode(http.Response res) {
    dynamic body;
    try {
      body = res.body.isEmpty ? null : json.decode(res.body);
    } catch (_) {
      body = null;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) return body;
    final isAuthCall = res.request?.url.path.contains('/auth/') ?? false;
    if (res.statusCode == 401 && !isAuthCall) onUnauthorized?.call();
    final message = body is Map && body['error'] is String ? body['error'] as String : 'Something went wrong (${res.statusCode})';
    throw ApiException(message, res.statusCode);
  }

  Future<dynamic> _send(Future<http.Response> Function() call) async {
    try {
      final res = await call().timeout(const Duration(seconds: 30));
      return _decode(res);
    } on ApiException {
      rethrow;
    } on TimeoutException {
      throw ApiException("The server took too long to answer.");
    } catch (_) {
      throw ApiException("Can't reach the server. Check your connection and the API address.");
    }
  }

  Future<dynamic> get(String path, [Map<String, String>? query]) =>
      _send(() => _client.get(_uri(path, query), headers: _headers()));

  Future<dynamic> post(String path, [Object? body]) =>
      _send(() => _client.post(_uri(path), headers: _headers(), body: body == null ? null : json.encode(body)));

  Future<dynamic> put(String path, Object body) =>
      _send(() => _client.put(_uri(path), headers: _headers(), body: json.encode(body)));

  Future<dynamic> delete(String path, [Object? body]) =>
      _send(() => _client.delete(_uri(path), headers: _headers(), body: body == null ? null : json.encode(body)));

  /// Sends a picture (profile photo or feedback screenshot) as a form upload
  Future<dynamic> uploadImage(String path, String field, List<int> bytes, String fileName, [Map<String, String> fields = const {}]) async {
    final lower = fileName.toLowerCase();
    final type = lower.endsWith('.png') ? MediaType('image', 'png') : lower.endsWith('.webp') ? MediaType('image', 'webp') : MediaType('image', 'jpeg');
    final req = http.MultipartRequest('POST', _uri(path))
      ..headers.addAll(_headers(json: false))
      ..fields.addAll(fields)
      ..files.add(http.MultipartFile.fromBytes(field, bytes, filename: fileName, contentType: type));
    return _send(() async => http.Response.fromStream(await _client.send(req)));
  }

  /// A form post with only text fields
  Future<dynamic> postForm(String path, Map<String, String> fields) async {
    final req = http.MultipartRequest('POST', _uri(path))
      ..headers.addAll(_headers(json: false))
      ..fields.addAll(fields);
    return _send(() async => http.Response.fromStream(await _client.send(req)));
  }

  Future<User> me() async => User.fromJson(Map<String, dynamic>.from(await get('/auth/me')));

  Future<dynamic> _multipart(String path, String filePath, Map<String, String> fields) async {
    final req = http.MultipartRequest('POST', _uri(path))
      ..headers.addAll(_headers(json: false))
      ..fields.addAll(fields)
      ..files.add(await http.MultipartFile.fromPath('video', filePath, contentType: _videoMediaType(filePath)));
    return _send(() async => http.Response.fromStream(await _client.send(req)));
  }

  /// multer checks the extension and a video/* type
  static MediaType _videoMediaType(String path) {
    final ext = path.split('.').last.toLowerCase();
    switch (ext) {
      case 'mov':
        return MediaType('video', 'quicktime');
      case 'webm':
        return MediaType('video', 'webm');
      case 'mkv':
        return MediaType('video', 'x-matroska');
      default:
        return MediaType('video', 'mp4');
    }
  }

  // ---------- auth ----------
  Future<(String, User)> login(String username, String password) async {
    final d = await post('/auth/login', {'username': username, 'password': password});
    return (d['token'] as String, User.fromJson(Map<String, dynamic>.from(d['user'])));
  }

  Future<(String, User)> register(String username, String email, String password) async {
    final d = await post('/auth/register', {'username': username, 'email': email, 'password': password});
    return (d['token'] as String, User.fromJson(Map<String, dynamic>.from(d['user'])));
  }

  // ---------- home ----------
  Future<HomeData> getHome() async => HomeData.fromJson(Map<String, dynamic>.from(await get('/home')));

  // ---------- groups ----------
  Future<List<Group>> getGroups() async =>
      ((await get('/groups')) as List).map((g) => Group.fromJson(Map<String, dynamic>.from(g))).toList();

  Future<Group> createGroup(String name, String watchModel, {String layout = 'poster'}) async => Group.fromJson(
      Map<String, dynamic>.from(await post('/groups', {'name': name, 'watchModel': watchModel, 'layout': layout}) as Map));

  Future<ClubPage> getClubPage(int groupId) async =>
      ClubPage.fromJson(Map<String, dynamic>.from(await get('/groups/$groupId/page')));

  Future<void> setClubLayout(int groupId, String layout) => put('/groups/$groupId/layout', {'layout': layout});

  /// Asks to join with an invite link or its token
  Future<String> joinGroup(String inviteCode) async {
    final d = await post('/groups/join/${Uri.encodeComponent(normalizeInviteCode(inviteCode))}');
    return (d['groupName'] ?? 'the group') as String;
  }

  /// The club an invite link opens, before asking to join
  Future<InvitePreview> getInvitePreview(String inviteCode) async => InvitePreview.fromJson(
      Map<String, dynamic>.from(await get('/invites/${Uri.encodeComponent(normalizeInviteCode(inviteCode))}') as Map));

  /// Leader only: a new invite link; the old link stops working
  Future<({String code, String url})> newInviteCode(int groupId) async {
    final d = Map<String, dynamic>.from(await post('/groups/$groupId/invite-code') as Map);
    return (code: d['invite_code'] as String, url: d['invite_url'] as String);
  }

  Future<List<PendingRequest>> getPending(int groupId) async => ((await get('/groups/$groupId/pending')) as List)
      .map((p) => PendingRequest.fromJson(Map<String, dynamic>.from(p)))
      .toList();

  Future<void> decidePending(int groupId, int pendingId, String action) =>
      post(pendingActionPath(groupId, pendingId, action));

  Future<bool> getMuted(int groupId) async => ((await get('/groups/$groupId/mute'))['muted'] ?? 0) == 1;

  Future<void> setMuted(int groupId, bool muted) => post('/groups/$groupId/mute', {'muted': muted});

  // ---------- sessions ----------
  Future<int> createSession(int groupId, {String? watchModel, int? deadlineDays, bool rewatch = false}) async {
    final d = await post('/sessions', {
      'groupId': groupId,
      if (rewatch) 'rewatch': true,
      if (watchModel != null) 'watchModel': watchModel,
      if (deadlineDays != null) 'deadlineDuration': deadlineDays,
    });
    return d['id'] as int;
  }

  Future<MovieSession> getSession(int id) async =>
      MovieSession.fromJson(Map<String, dynamic>.from(await get('/sessions/$id')));

  Future<void> setWatchMode(int id, String watchModel, {int? deadlineDays}) =>
      put('/sessions/$id/watch-mode', {'watchModel': watchModel, if (deadlineDays != null) 'deadlineDuration': deadlineDays});

  Future<List<Suggestion>> getSuggestions(int id) async => ((await get('/sessions/$id/suggestions')) as List)
      .map((s) => Suggestion.fromJson(Map<String, dynamic>.from(s)))
      .toList();

  Future<void> suggest(int id, MovieResult movie) => post('/sessions/$id/suggestions', suggestionPayload(movie));

  Future<PickResult> spin(int id) async =>
      PickResult.fromJson(Map<String, dynamic>.from(await post('/sessions/$id/select-movie')));

  /// Leader only, before any review: picks again from the other suggestions
  Future<PickResult> respin(int id) async =>
      PickResult.fromJson(Map<String, dynamic>.from(await post('/sessions/$id/respin')));

  /// Uses my one veto for this movie night; the wheel spins again without the vetoed movie
  Future<PickResult> veto(int id) async => PickResult.fromJson(Map<String, dynamic>.from(await post('/sessions/$id/veto')));

  Future<List<MemberStatus>> getWatchStatus(int id) async => ((await get('/sessions/$id/watch-status')) as List)
      .map((m) => MemberStatus.fromJson(Map<String, dynamic>.from(m)))
      .toList();

  Future<void> setWatchDate(int id, DateTime date) =>
      post('/sessions/$id/watch-date', {'watchDate': date.toUtc().toIso8601String()});

  /// Takes no body: the personal watch date is kept on the server
  Future<void> markWatched(int id) => post('/sessions/$id/mark-watched');

  // Ratings and written reviews
  Future<RatingsResult> getRatings(int id) async =>
      RatingsResult.fromJson(Map<String, dynamic>.from(await get('/sessions/$id/ratings')));

  Future<void> saveRating(int id, int stars, String review) =>
      put('/sessions/$id/rating', {'stars': stars, 'review': review});

  Future<List<WatchedMovie>> getWatched() async =>
      ((await get('/me/watched')) as List).map((r) => WatchedMovie.fromJson(Map<String, dynamic>.from(r))).toList();

  Future<YearReview> getYear({int? year}) async =>
      YearReview.fromJson(Map<String, dynamic>.from(await get('/me/year', year == null ? null : {'year': '$year'})));

  Future<List<TimeSlot>> getSlots(int id) async => ((await get('/sessions/$id/vote-slots')) as List)
      .map((s) => TimeSlot.fromJson(Map<String, dynamic>.from(s)))
      .toList();

  Future<void> addSlots(int id, List<DateTime> times) =>
      post('/sessions/$id/vote-slots', {'proposedTimes': times.map((t) => t.toUtc().toIso8601String()).toList()});

  Future<void> vote(int id, List<int> slotIds) => post('/sessions/$id/vote', {'slotIds': slotIds});

  Future<void> finalizeVote(int id) => post('/sessions/$id/finalize-vote');

  Future<ReviewsResult> getReviews(int id) async => normalizeReviews(await get('/sessions/$id/reviews'));

  Future<void> uploadReview(int id, String filePath, {double? durationSeconds}) => _multipart(
        '/sessions/$id/reviews',
        filePath,
        {if (durationSeconds != null) 'durationSeconds': durationSeconds.toStringAsFixed(1)},
      );

  /// Returns (locked, messages)
  Future<(bool, List<ChatMessage>)> getChat(int id, {int after = 0}) async {
    final d = await get('/sessions/$id/chat', {if (after > 0) 'after': '$after'});
    final list = (d is Map && d['messages'] is List) ? d['messages'] as List : const [];
    return (
      d is Map && d['locked'] == true,
      list.map((m) => ChatMessage.fromJson(Map<String, dynamic>.from(m))).toList(),
    );
  }

  /// The server reads "content" (not "message")
  Future<ChatMessage> sendChatText(int id, String content) async {
    final d = await post('/sessions/$id/chat', {'content': content});
    return ChatMessage.fromJson(Map<String, dynamic>.from(d['data']));
  }

  Future<ChatMessage> sendChatVideo(int id, String filePath, {double? durationSeconds}) async {
    final d = await _multipart('/sessions/$id/chat', filePath, {
      if (durationSeconds != null) 'durationSeconds': durationSeconds.toStringAsFixed(1),
    });
    return ChatMessage.fromJson(Map<String, dynamic>.from(d['data']));
  }

  Future<void> extendDeadline(int id, int days) => post('/sessions/$id/extend-deadline', {'days': days});

  Future<void> closeSession(int id) => post('/sessions/$id/close');

  // ---------- calendar ----------
  Future<String> googleCalendarUrl(int id) async => (await get('/sessions/$id/calendar/google-url'))['url'] as String;

  /// webcal:// link for Apple Calendar and an https .ics link; both are signed
  Future<(String, String)> appleCalendarUrls(int id) async {
    final d = await get('/sessions/$id/calendar/apple-url');
    return (d['url'] as String, d['icsUrl'] as String);
  }

  // ---------- TMDB ----------
  Future<List<MovieResult>> searchMovies(String query) async =>
      ((await get('/tmdb/search', {'query': query})) as List)
          .map((m) => MovieResult.fromJson(Map<String, dynamic>.from(m)))
          .toList();

  Future<Map<String, dynamic>> movieDetails(int tmdbId) async =>
      Map<String, dynamic>.from(await get('/tmdb/movie/$tmdbId'));

  Future<Map<String, dynamic>?> watchProviders(int tmdbId) async {
    final d = await get('/tmdb/movie/$tmdbId/providers');
    return d == null ? null : Map<String, dynamic>.from(d);
  }

  // ---------- notifications ----------
  Future<List<AppNotification>> getNotifications() async => ((await get('/notifications')) as List)
      .map((n) => AppNotification.fromJson(Map<String, dynamic>.from(n)))
      .toList();

  Future<int> unreadCount() async => ((await get('/notifications/unread-count'))['count'] ?? 0) as int;

  Future<void> markRead(int id) => post('/notifications/$id/read');

  Future<void> markAllRead() => post('/notifications/read-all');

  Future<Map<String, bool>> getPreferences() async {
    final list = (await get('/notification-preferences')) as List;
    return {for (final p in list) p['notification_type'] as String: p['enabled'] == 1 || p['enabled'] == true};
  }

  Future<void> setPreference(String type, bool enabled) =>
      post('/notification-preferences', {'notificationType': type, 'enabled': enabled});
}
