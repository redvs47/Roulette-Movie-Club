// Plain data classes for API responses. Fields mirror the backend's JSON.

import '../util/names.dart';

int _int(dynamic v, [int fallback = 0]) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v) ?? fallback;
  if (v is bool) return v ? 1 : 0;
  return fallback;
}

int? _intOrNull(dynamic v) => v == null ? null : _int(v);

double? _double(dynamic v) {
  if (v is num) return v.toDouble();
  if (v is String) return double.tryParse(v);
  return null;
}

bool _bool(dynamic v) => v == true || v == 1 || v == '1';

/// SQLite timestamps come back as "YYYY-MM-DD HH:MM:SS" in UTC.
DateTime? parseServerTime(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  if (s.isEmpty) return null;
  final hasZone = RegExp(r'(Z|[+-]\d\d:?\d\d)$').hasMatch(s);
  return DateTime.tryParse(hasZone ? s : '${s.replaceFirst(' ', 'T')}Z')?.toLocal();
}

class User {
  final int id;
  final String username;
  final String email;

  User({required this.id, required this.username, required this.email});

  factory User.fromJson(Map<String, dynamic> j) =>
      User(id: _int(j['id']), username: displayName(j['username']), email: j['email'] ?? '');

  Map<String, dynamic> toJson() => {'id': id, 'username': username, 'email': email};
}

class Group {
  final int id;
  final String name;
  final int createdBy;
  final String inviteCode;
  final String? inviteUrl;
  final String defaultWatchModel;
  final int memberCount;
  final bool isLeader;
  final int pendingCount;
  final int? activeSessionId;

  Group({
    required this.id,
    required this.name,
    required this.createdBy,
    required this.inviteCode,
    this.inviteUrl,
    required this.defaultWatchModel,
    required this.memberCount,
    required this.isLeader,
    required this.pendingCount,
    this.activeSessionId,
  });

  Group copyWith({String? inviteCode, String? inviteUrl}) => Group(
        id: id,
        name: name,
        createdBy: createdBy,
        inviteCode: inviteCode ?? this.inviteCode,
        inviteUrl: inviteUrl ?? this.inviteUrl,
        defaultWatchModel: defaultWatchModel,
        memberCount: memberCount,
        isLeader: isLeader,
        pendingCount: pendingCount,
        activeSessionId: activeSessionId,
      );

  factory Group.fromJson(Map<String, dynamic> j) => Group(
        id: _int(j['id']),
        name: j['name'] ?? '',
        createdBy: _int(j['created_by']),
        inviteCode: j['invite_code'] ?? '',
        inviteUrl: j['invite_url'],
        defaultWatchModel: j['default_watch_model'] ?? 'solo',
        memberCount: _int(j['member_count'], 1),
        isLeader: _bool(j['is_leader']),
        pendingCount: _int(j['pending_count']),
        activeSessionId: _intOrNull(j['active_session_id']),
      );
}

/// What an invite link opens, shown before someone asks to join
class InvitePreview {
  final int groupId;
  final String name;
  final String leader;
  final int memberCount;
  final String watchModel;
  final String? movieTitle;
  final String? posterPath;
  final String inviteCode;
  final bool isMember;
  final bool isPending;

  InvitePreview({
    required this.groupId,
    required this.name,
    required this.leader,
    required this.memberCount,
    required this.watchModel,
    this.movieTitle,
    this.posterPath,
    required this.inviteCode,
    required this.isMember,
    required this.isPending,
  });

  factory InvitePreview.fromJson(Map<String, dynamic> j) => InvitePreview(
        groupId: _int(j['group_id']),
        name: j['name'] ?? '',
        leader: displayName(j['leader']),
        memberCount: _int(j['member_count'], 1),
        watchModel: j['watch_model'] ?? 'solo',
        movieTitle: j['movie_title'],
        posterPath: j['poster_path'],
        inviteCode: j['invite_code'] ?? '',
        isMember: _bool(j['is_member']),
        isPending: _bool(j['is_pending']),
      );
}

class PendingRequest {
  final int id;
  final int userId;
  final String username;

  PendingRequest({required this.id, required this.userId, required this.username});

  factory PendingRequest.fromJson(Map<String, dynamic> j) =>
      PendingRequest(id: _int(j['id']), userId: _int(j['user_id']), username: displayName(j['username']));
}

class MyStatus {
  final bool hasSuggested;
  final bool hasWatched;
  final DateTime? personalWatchDate;
  final bool hasReviewed;

  const MyStatus({
    this.hasSuggested = false,
    this.hasWatched = false,
    this.personalWatchDate,
    this.hasReviewed = false,
  });

  factory MyStatus.fromJson(Map<String, dynamic>? j) {
    if (j == null) return const MyStatus();
    return MyStatus(
      hasSuggested: _bool(j['has_suggested']),
      hasWatched: _bool(j['has_watched']),
      personalWatchDate: parseServerTime(j['personal_watch_date']),
      hasReviewed: _bool(j['has_reviewed']),
    );
  }
}

class MovieSession {
  final int id;
  final int groupId;
  final String groupName;
  final String status;
  final String watchModel;
  final int deadlineDuration;
  final DateTime? deadlineDate;
  final DateTime? scheduledWatchTime;
  final int? selectedMovieId;
  final String? selectedMovieTitle;
  final String? posterPath;
  final int? tmdbId;
  final String? releaseYear;
  final String? overview;
  final bool isLeader;
  final int memberCount;
  final bool canRespin;
  final MyStatus me;

  MovieSession({
    required this.id,
    required this.groupId,
    required this.groupName,
    required this.status,
    required this.watchModel,
    required this.deadlineDuration,
    this.deadlineDate,
    this.scheduledWatchTime,
    this.selectedMovieId,
    this.selectedMovieTitle,
    this.posterPath,
    this.tmdbId,
    this.releaseYear,
    this.overview,
    required this.isLeader,
    required this.memberCount,
    this.canRespin = false,
    required this.me,
  });

  bool get isSolo => watchModel != 'party';
  bool get isPicked => selectedMovieId != null;

  factory MovieSession.fromJson(Map<String, dynamic> j) => MovieSession(
        id: _int(j['id']),
        groupId: _int(j['group_id']),
        groupName: j['group_name'] ?? '',
        status: j['status'] ?? 'collecting_suggestions',
        watchModel: j['watch_model'] ?? 'solo',
        deadlineDuration: _int(j['deadline_duration'], 7),
        deadlineDate: parseServerTime(j['deadline_date']),
        scheduledWatchTime: parseServerTime(j['scheduled_watch_time']),
        selectedMovieId: _intOrNull(j['selected_movie_id']),
        selectedMovieTitle: j['selected_movie_title'],
        posterPath: j['poster_path'],
        tmdbId: _intOrNull(j['tmdb_id']),
        releaseYear: j['release_year']?.toString(),
        overview: j['overview'],
        isLeader: _bool(j['is_leader']),
        memberCount: _int(j['member_count'], 1),
        canRespin: _bool(j['can_respin']),
        me: MyStatus.fromJson(j['me'] is Map ? Map<String, dynamic>.from(j['me'] as Map) : null),
      );
}

class Suggestion {
  final int id;
  final int userId;
  final String username;
  final String movieTitle;
  final int? tmdbId;
  final String? posterPath;
  final String? releaseYear;

  Suggestion({
    required this.id,
    required this.userId,
    required this.username,
    required this.movieTitle,
    this.tmdbId,
    this.posterPath,
    this.releaseYear,
  });

  factory Suggestion.fromJson(Map<String, dynamic> j) => Suggestion(
        id: _int(j['id']),
        userId: _int(j['user_id']),
        username: displayName(j['username']),
        movieTitle: j['movie_title'] ?? '',
        tmdbId: _intOrNull(j['tmdb_id']),
        posterPath: j['poster_path'],
        releaseYear: j['release_year']?.toString(),
      );
}

/// A TMDB search result from GET /tmdb/search
class MovieResult {
  final int tmdbId;
  final String title;
  final String? releaseYear;
  final String? posterPath;
  final double? voteAverage;
  final String? overview;

  MovieResult({
    required this.tmdbId,
    required this.title,
    this.releaseYear,
    this.posterPath,
    this.voteAverage,
    this.overview,
  });

  factory MovieResult.fromJson(Map<String, dynamic> j) => MovieResult(
        tmdbId: _int(j['tmdb_id'] ?? j['id']),
        title: j['title'] ?? '',
        releaseYear: j['release_year']?.toString(),
        posterPath: j['poster_path'],
        voteAverage: _double(j['vote_average']),
        overview: j['overview'],
      );
}

class TimeSlot {
  final int id;
  final DateTime time;
  final int voteCount;
  final bool myVote;
  final List<String> voters;

  TimeSlot({required this.id, required this.time, required this.voteCount, required this.myVote, required this.voters});

  factory TimeSlot.fromJson(Map<String, dynamic> j) => TimeSlot(
        id: _int(j['id']),
        time: parseServerTime(j['proposed_time']) ?? DateTime.now(),
        voteCount: _int(j['vote_count']),
        myVote: _bool(j['my_vote']),
        voters: (j['voters'] is List) ? List<String>.from(j['voters']) : const [],
      );
}

class MemberStatus {
  final int userId;
  final String username;
  final bool hasWatched;
  final bool hasReviewed;
  final DateTime? personalWatchDate;

  MemberStatus({
    required this.userId,
    required this.username,
    required this.hasWatched,
    required this.hasReviewed,
    this.personalWatchDate,
  });

  factory MemberStatus.fromJson(Map<String, dynamic> j) => MemberStatus(
        userId: _int(j['user_id']),
        username: displayName(j['username']),
        hasWatched: _bool(j['has_watched']),
        hasReviewed: _bool(j['has_reviewed']),
        personalWatchDate: parseServerTime(j['personal_watch_date']),
      );
}

class ChatMessage {
  final int id;
  final int userId;
  final String username;
  final String type; // text | video
  final String? content;
  final String? videoUrl;
  final bool isReview;
  final DateTime createdAt;

  ChatMessage({
    required this.id,
    required this.userId,
    required this.username,
    required this.type,
    this.content,
    this.videoUrl,
    required this.isReview,
    required this.createdAt,
  });

  bool get isVideo => type == 'video';

  factory ChatMessage.fromJson(Map<String, dynamic> j) => ChatMessage(
        id: _int(j['id']),
        userId: _int(j['user_id']),
        username: displayName(j['username']),
        type: j['message_type'] ?? 'text',
        content: j['content'],
        videoUrl: j['video_url'],
        isReview: _bool(j['is_review']),
        createdAt: parseServerTime(j['created_at']) ?? DateTime.now(),
      );
}

class AppNotification {
  final int id;
  final String type;
  final String title;
  final String message;
  final int? sessionId;
  final int? groupId;
  final bool isRead;
  final DateTime? createdAt;

  AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.message,
    this.sessionId,
    this.groupId,
    required this.isRead,
    this.createdAt,
  });

  AppNotification read() => AppNotification(
        id: id,
        type: type,
        title: title,
        message: message,
        sessionId: sessionId,
        groupId: groupId,
        isRead: true,
        createdAt: createdAt,
      );

  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: _int(j['id']),
        type: j['type'] ?? '',
        title: j['title'] ?? '',
        message: j['message'] ?? '',
        sessionId: _intOrNull(j['session_id']),
        groupId: _intOrNull(j['group_id']),
        isRead: _bool(j['is_read']),
        createdAt: parseServerTime(j['created_at']),
      );
}

/// Result of the random pick, used by the reveal animation
class PickResult {
  final Suggestion selected;
  final List<Suggestion> candidates;

  PickResult({required this.selected, required this.candidates});

  factory PickResult.fromJson(Map<String, dynamic> j) => PickResult(
        selected: Suggestion.fromJson(Map<String, dynamic>.from(j['selectedMovie'] as Map)),
        candidates: ((j['candidates'] as List?) ?? const [])
            .map((c) => Suggestion.fromJson(Map<String, dynamic>.from(c as Map)))
            .toList(),
      );
}

/// One movie night on the home screen (GET /home)
class HomeNight {
  final int sessionId;
  final int groupId;
  final String groupName;
  final String status;
  final DateTime? deadline;
  final String? movieTitle;
  final String? posterPath;
  final int memberCount;
  final int watchedCount;
  final int suggestionCount;
  final bool meWatched;
  final DateTime? createdAt;

  HomeNight({
    required this.sessionId,
    required this.groupId,
    required this.groupName,
    required this.status,
    this.deadline,
    this.movieTitle,
    this.posterPath,
    this.memberCount = 0,
    this.watchedCount = 0,
    this.suggestionCount = 0,
    this.meWatched = false,
    this.createdAt,
  });

  bool get picked => movieTitle != null && status != 'collecting_suggestions';

  factory HomeNight.fromJson(Map<String, dynamic> j) => HomeNight(
        sessionId: _int(j['session_id']),
        groupId: _int(j['group_id']),
        groupName: j['group_name'] ?? '',
        status: j['status'] ?? 'collecting_suggestions',
        deadline: parseServerTime(j['deadline_date']),
        movieTitle: j['movie_title'],
        posterPath: j['poster_path'],
        memberCount: _int(j['member_count']),
        watchedCount: _int(j['watched_count']),
        suggestionCount: _int(j['suggestion_count']),
        meWatched: _bool(j['me_watched']),
        createdAt: parseServerTime(j['created_at']),
      );
}

class HomeData {
  final List<HomeNight> active;
  final List<HomeNight> recent;

  const HomeData({this.active = const [], this.recent = const []});

  factory HomeData.fromJson(Map<String, dynamic> j) => HomeData(
        active: ((j['active'] as List?) ?? []).map((e) => HomeNight.fromJson(Map<String, dynamic>.from(e))).toList(),
        recent: ((j['recent'] as List?) ?? []).map((e) => HomeNight.fromJson(Map<String, dynamic>.from(e))).toList(),
      );
}
