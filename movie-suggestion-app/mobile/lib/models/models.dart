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

  /// Everything the server sent about the account (name choice, picture, tastes)
  final Map<String, dynamic> raw;

  User({required this.id, required this.username, required this.email, Map<String, dynamic>? raw}) : raw = raw ?? const {};

  factory User.fromJson(Map<String, dynamic> j) =>
      User(id: _int(j['id']), username: (j['username'] ?? '').toString(), email: j['email'] ?? '', raw: Map<String, dynamic>.from(j));

  /// The name clubmates see: the username, or their own name if they chose it
  String get name => displayName((raw['name'] ?? username).toString());
  String get realName => (raw['real_name'] ?? '').toString();
  bool get showRealName => raw['show_real_name'] == true;
  Map<String, dynamic>? get avatar => raw['avatar'] is Map ? Map<String, dynamic>.from(raw['avatar']) : null;
  Map<String, dynamic> get allTime => raw['all_time'] is Map ? Map<String, dynamic>.from(raw['all_time']) : const {};
  String get visibility => raw['profile_visibility'] == 'link' ? 'link' : 'club';

  User copyWithRaw(Map<String, dynamic> changes) => User.fromJson({...raw, 'id': id, 'username': username, 'email': email, ...changes});

  Map<String, dynamic> toJson() => {...raw, 'id': id, 'username': username, 'email': email};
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
  final bool usedVeto;

  const MyStatus({
    this.hasSuggested = false,
    this.hasWatched = false,
    this.personalWatchDate,
    this.hasReviewed = false,
    this.usedVeto = false,
  });

  factory MyStatus.fromJson(Map<String, dynamic>? j) {
    if (j == null) return const MyStatus();
    return MyStatus(
      hasSuggested: _bool(j['has_suggested']),
      hasWatched: _bool(j['has_watched']),
      personalWatchDate: parseServerTime(j['personal_watch_date']),
      hasReviewed: _bool(j['has_reviewed']),
      usedVeto: _bool(j['used_veto']),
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
  final bool canVeto;
  final List<String> vetoNotes;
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
    this.canVeto = false,
    this.vetoNotes = const [],
    required this.me,
    this.raw = const {},
  });

  /// Everything the server sent (theme, guest and rewatch flags, heads-ups)
  final Map<String, dynamic> raw;

  bool get isSolo => watchModel != 'party';
  bool get isPicked => selectedMovieId != null;
  bool get isRewatch => raw['is_rewatch'] == true;
  bool get isGuest => raw['me'] is Map && raw['me']['is_guest'] == true;
  String get clubLayout => raw['club_layout'] == 'stubs' ? 'stubs' : 'poster';
  String? get pickedBy => raw['picked_by'] as String?;
  String? get themeLabel => (raw['theme_label'] ?? (raw['theme'] is Map ? raw['theme']['label'] : null)) as String?;
  List<String> get avoidHits => raw['me'] is Map && raw['me']['avoid_genres_hit'] is List ? [for (final g in raw['me']['avoid_genres_hit']) '$g'] : const [];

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
        canVeto: _bool(j['can_veto']),
        vetoNotes: ((j['vetoes'] as List?) ?? [])
            .map((v) => '${displayName((v as Map)['username'])} vetoed ${v['movie_title']}')
            .toList(),
        me: MyStatus.fromJson(j['me'] is Map ? Map<String, dynamic>.from(j['me'] as Map) : null),
        raw: j,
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

  /// From the member's own Letterboxd import; only they see it
  final bool meSeen;

  Suggestion({
    required this.id,
    required this.userId,
    required this.username,
    required this.movieTitle,
    this.tmdbId,
    this.posterPath,
    this.releaseYear,
    this.meSeen = false,
  });

  factory Suggestion.fromJson(Map<String, dynamic> j) => Suggestion(
        id: _int(j['id']),
        userId: _int(j['user_id']),
        username: displayName(j['username']),
        movieTitle: j['movie_title'] ?? '',
        tmdbId: _intOrNull(j['tmdb_id']),
        posterPath: j['poster_path'],
        releaseYear: j['release_year']?.toString(),
        meSeen: j['me_seen'] == true,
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
  // Video reviews only: the review's own id (for captions, reporting, removing) and its captions
  final int? reviewId;
  final String? captions;
  final String? captionsStatus;
  final Map<String, dynamic>? avatar;

  ChatMessage({
    this.reviewId,
    this.captions,
    this.captionsStatus,
    this.avatar,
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
  bool get isVoice => type == 'voice';

  factory ChatMessage.fromJson(Map<String, dynamic> j) => ChatMessage(
        id: _int(j['id']),
        userId: _int(j['user_id']),
        username: displayName(j['username']),
        type: j['message_type'] ?? 'text',
        content: j['content'],
        videoUrl: j['video_url'],
        isReview: _bool(j['is_review']),
        createdAt: parseServerTime(j['created_at']) ?? DateTime.now(),
        reviewId: j['review_id'] == null ? null : _int(j['review_id']),
        captions: j['captions'],
        captionsStatus: j['captions_status'],
        avatar: j['avatar'] is Map ? Map<String, dynamic>.from(j['avatar'] as Map) : null,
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

// ---------- Ratings, watched history, Year in Review ----------

class Rating {
  final int userId;
  final String username;
  final int stars;
  final String? review;

  Rating({required this.userId, required this.username, required this.stars, this.review});

  factory Rating.fromJson(Map<String, dynamic> j) => Rating(
        userId: _int(j['user_id']),
        username: displayName(j['username']),
        stars: _int(j['stars']),
        review: j['review'] as String?,
      );
}

class RatingsResult {
  final double? average;
  final int count;
  final bool locked;
  final int? myStars;
  final String? myReview;
  final List<Rating> ratings;

  RatingsResult(
      {this.average, required this.count, required this.locked, this.myStars, this.myReview, required this.ratings});

  factory RatingsResult.fromJson(Map<String, dynamic> j) {
    final mine = j['mine'] is Map ? Map<String, dynamic>.from(j['mine']) : null;
    return RatingsResult(
      average: _double(j['average']),
      count: _int(j['count']),
      locked: _bool(j['locked']),
      myStars: mine == null ? null : _int(mine['stars']),
      myReview: mine?['review'] as String?,
      ratings: ((j['ratings'] as List?) ?? []).map((r) => Rating.fromJson(Map<String, dynamic>.from(r))).toList(),
    );
  }
}

class WatchedMovie {
  final int sessionId;
  final int groupId;
  final String groupName;
  final String title;
  final String? posterPath;
  final String? releaseYear;
  final String? pickedBy;
  final DateTime? watchedAt;
  final int? stars;
  final String? review;

  WatchedMovie({
    required this.sessionId,
    required this.groupId,
    required this.groupName,
    required this.title,
    this.posterPath,
    this.releaseYear,
    this.pickedBy,
    this.watchedAt,
    this.stars,
    this.review,
  });

  factory WatchedMovie.fromJson(Map<String, dynamic> j) => WatchedMovie(
        sessionId: _int(j['session_id']),
        groupId: _int(j['group_id']),
        groupName: (j['group_name'] ?? '') as String,
        title: (j['movie_title'] ?? '') as String,
        posterPath: j['poster_path'] as String?,
        releaseYear: j['release_year']?.toString(),
        pickedBy: j['picked_by'] == null ? null : displayName(j['picked_by']),
        watchedAt: parseServerTime(j['watched_at']),
        stars: j['stars'] == null ? null : _int(j['stars']),
        review: j['review'] as String?,
      );
}

class ClubYear {
  final int groupId;
  final String name;
  final int movies;
  final double? average;
  final String? bestPicker;
  final double? bestPickerAverage;
  final String? topMovie;

  ClubYear(
      {required this.groupId,
      required this.name,
      required this.movies,
      this.average,
      this.bestPicker,
      this.bestPickerAverage,
      this.topMovie});

  factory ClubYear.fromJson(Map<String, dynamic> j) {
    final best = j['best_picker'] is Map ? Map<String, dynamic>.from(j['best_picker']) : null;
    final top = j['top_movie'] is Map ? Map<String, dynamic>.from(j['top_movie']) : null;
    return ClubYear(
      groupId: _int(j['group_id']),
      name: (j['name'] ?? '') as String,
      movies: _int(j['movies']),
      average: _double(j['average']),
      bestPicker: best == null ? null : displayName(best['username']),
      bestPickerAverage: best == null ? null : _double(best['average']),
      topMovie: top?['title'] as String?,
    );
  }
}

class YearReview {
  final int year;
  final int watchedCount;
  final double? averageRating;
  final int picks;
  final List<WatchedMovie> topRated;
  final List<ClubYear> clubs;
  final String? favoriteGenre;
  final String? topDirector;

  YearReview(
      {required this.year,
      required this.watchedCount,
      this.averageRating,
      required this.picks,
      required this.topRated,
      required this.clubs,
      this.favoriteGenre,
      this.topDirector});

  factory YearReview.fromJson(Map<String, dynamic> j) => YearReview(
        year: _int(j['year']),
        watchedCount: _int(j['watched_count']),
        averageRating: _double(j['average_rating']),
        picks: _int(j['picks']),
        topRated:
            ((j['top_rated'] as List?) ?? []).map((r) => WatchedMovie.fromJson(Map<String, dynamic>.from(r))).toList(),
        clubs: ((j['clubs'] as List?) ?? []).map((r) => ClubYear.fromJson(Map<String, dynamic>.from(r))).toList(),
        favoriteGenre: j['favorite_genre'] as String?,
        topDirector: j['top_director'] as String?,
      );
}

// ---------- Club page ----------

class ClubPick {
  final int sessionId;
  final String title;
  final String? posterPath;
  final String? pickedBy;
  final DateTime? watchedOn;
  final double? average;
  final int ratingCount;
  final String? reviewText;
  final String? reviewBy;
  final int? tmdbId;

  ClubPick({
    required this.sessionId,
    required this.title,
    this.tmdbId,
    this.posterPath,
    this.pickedBy,
    this.watchedOn,
    this.average,
    this.ratingCount = 0,
    this.reviewText,
    this.reviewBy,
  });

  factory ClubPick.fromJson(Map<String, dynamic> j) {
    final r = j['top_review'] is Map ? Map<String, dynamic>.from(j['top_review']) : null;
    return ClubPick(
      sessionId: _int(j['session_id']),
      title: (j['movie_title'] ?? '') as String,
      posterPath: j['poster_path'] as String?,
      pickedBy: j['picked_by'] == null ? null : displayName(j['picked_by']),
      watchedOn: parseServerTime(j['watched_on']),
      average: _double(j['average']),
      ratingCount: _int(j['rating_count']),
      reviewText: r?['text'] as String?,
      reviewBy: r == null ? null : displayName(r['username']),
      tmdbId: _intOrNull(j['tmdb_id']),
    );
  }
}

class ClubPage {
  final int id;
  final String name;
  final String layout;
  final String defaultWatchModel;
  final bool isLeader;
  final String? leader;
  final DateTime? createdAt;
  final List<String> members;
  final MovieSession? active;
  final String? activePickedBy;
  final int activeWatched;
  final int activeSuggestions;
  final int activeVoters;
  final List<TimeSlot> slots;
  final List<ClubPick> history;
  final ClubYear year;
  final int yearNumber;

  /// Everything the server sent, for the theme, Hall of Fame, Pick History and members
  final Map<String, dynamic> raw;

  ClubPage({
    required this.id,
    required this.name,
    required this.layout,
    required this.defaultWatchModel,
    required this.isLeader,
    this.leader,
    this.createdAt,
    required this.members,
    this.active,
    this.activePickedBy,
    this.activeWatched = 0,
    this.activeSuggestions = 0,
    this.activeVoters = 0,
    this.slots = const [],
    required this.history,
    required this.year,
    required this.yearNumber,
    this.raw = const {},
  });

  bool get isStubs => layout == 'stubs';

  factory ClubPage.fromJson(Map<String, dynamic> j) {
    final g = Map<String, dynamic>.from(j['group'] as Map);
    final a = j['active'] is Map ? Map<String, dynamic>.from(j['active']) : null;
    final y = j['year'] is Map ? Map<String, dynamic>.from(j['year']) : <String, dynamic>{};
    return ClubPage(
      id: _int(g['id']),
      name: (g['name'] ?? '') as String,
      layout: g['layout'] == 'stubs' ? 'stubs' : 'poster',
      defaultWatchModel: (g['default_watch_model'] ?? 'solo') as String,
      isLeader: _bool(g['is_leader']),
      leader: g['leader'] == null ? null : displayName(g['leader']),
      createdAt: parseServerTime(g['created_at']),
      members: ((j['members'] as List?) ?? []).map((m) => displayName((m as Map)['username'])).toList(),
      active: a == null ? null : MovieSession.fromJson({...a, 'is_leader': g['is_leader'], 'member_count': g['member_count']}),
      activePickedBy: a?['picked_by'] == null || a!['picked_by'] == '' ? null : displayName(a['picked_by']),
      activeWatched: _int(a?['watched_count']),
      activeSuggestions: _int(a?['suggestion_count']),
      activeVoters: _int(a?['voter_count']),
      slots: ((a?['slots'] as List?) ?? []).map((s) => TimeSlot.fromJson(Map<String, dynamic>.from(s))).toList(),
      history: ((j['history'] as List?) ?? []).map((h) => ClubPick.fromJson(Map<String, dynamic>.from(h))).toList(),
      year: ClubYear.fromJson({...y, 'group_id': g['id'], 'name': g['name']}),
      yearNumber: _int(y['year'], DateTime.now().year),
      raw: j,
    );
  }
}
