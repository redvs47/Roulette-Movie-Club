import '../models/models.dart';

/// Pure helpers for the movie night flow, mirrored from the web app's
/// src/lib/session.js and covered by test/session_logic_test.dart.

const int maxReviewSeconds = 180;

const Map<String, String> statusLabels = {
  'collecting_suggestions': 'Taking suggestions',
  'voting': 'Voting on a time',
  'watching': 'Watching',
  'closed': 'Closed',
};

const List<MapEntry<int, String>> deadlineOptions = [
  MapEntry(7, '1 week'),
  MapEntry(14, '2 weeks'),
  MapEntry(21, '3 weeks'),
];

class ReviewsResult {
  final bool locked;
  final List<ChatMessage> reviews;
  final int reviewCount;

  const ReviewsResult({required this.locked, required this.reviews, required this.reviewCount});
}

/// The reviews endpoint returns { locked, reviews }; an older server
/// returned a bare list. Accept both.
ReviewsResult normalizeReviews(dynamic data) {
  List<ChatMessage> parse(List list) =>
      list.map((r) => ChatMessage.fromJson({...Map<String, dynamic>.from(r as Map), 'message_type': 'video', 'is_review': 1})).toList();
  if (data is List) return ReviewsResult(locked: false, reviews: parse(data), reviewCount: data.length);
  if (data is Map) {
    final list = data['reviews'] is List ? data['reviews'] as List : const [];
    final count = data['review_count'];
    return ReviewsResult(
      locked: data['locked'] == true,
      reviews: parse(list),
      reviewCount: count is num ? count.toInt() : list.length,
    );
  }
  return const ReviewsResult(locked: true, reviews: [], reviewCount: 0);
}

/// Body for POST /sessions/:id/suggestions. tmdbId is required by the server.
Map<String, dynamic> suggestionPayload(MovieResult m) => {
      'movieTitle': m.title,
      'tmdbId': m.tmdbId,
      'posterPath': m.posterPath,
      'releaseYear': (m.releaseYear == null || m.releaseYear == 'N/A') ? null : m.releaseYear,
      'voteAverage': m.voteAverage,
      'overview': m.overview,
    };

String pendingActionPath(int groupId, int pendingId, String action) {
  if (action != 'approve' && action != 'deny') throw ArgumentError('Unknown action $action');
  return '/groups/$groupId/pending/$pendingId/$action';
}

List<Group> groupsWithPendingRequests(List<Group> groups) =>
    groups.where((g) => g.isLeader && g.pendingCount > 0).toList();

/// Which panels the session screen shows right now
class SessionView {
  final String stage; // suggest | voting | watching | closed
  final bool picked;
  final bool canChooseMode;
  final bool needsWatchDate;
  final bool canMarkWatched;
  final bool canReview;
  final bool needsWatchFirst;
  final bool chatUnlocked;
  final bool showCalendar;
  final bool isLeader;
  final bool canRespin;

  SessionView({
    required this.stage,
    required this.picked,
    required this.canChooseMode,
    required this.needsWatchDate,
    required this.canMarkWatched,
    required this.canReview,
    this.needsWatchFirst = false,
    required this.chatUnlocked,
    required this.showCalendar,
    required this.isLeader,
    required this.canRespin,
  });

  factory SessionView.of(MovieSession s) {
    final stage = s.status == 'collecting_suggestions' ? 'suggest' : s.status;
    return SessionView(
      stage: stage,
      picked: s.isPicked,
      canChooseMode: stage == 'suggest' && s.isLeader,
      needsWatchDate: stage == 'watching' && s.isSolo && s.me.personalWatchDate == null,
      canMarkWatched: stage == 'watching' && !s.me.hasWatched,
      // The discussion opens after you've watched it and sent your video review
      canReview: stage == 'watching' && s.me.hasWatched && !s.me.hasReviewed,
      needsWatchFirst: stage == 'watching' && !s.me.hasWatched && !s.me.hasReviewed,
      chatUnlocked: s.me.hasReviewed,
      showCalendar: s.isPicked &&
          ((!s.isSolo && s.scheduledWatchTime != null) || (s.isSolo && s.me.personalWatchDate != null)),
      isLeader: s.isLeader,
      canRespin: s.canRespin,
    );
  }
}

bool canSpin(MovieSession s, List<Suggestion> suggestions) =>
    s.status == 'collecting_suggestions' && suggestions.length >= 2;

/// Slots grouped by local day, in time order
List<MapEntry<DateTime, List<TimeSlot>>> groupSlotsByDay(List<TimeSlot> slots) {
  final sorted = [...slots]..sort((a, b) => a.time.compareTo(b.time));
  final days = <DateTime, List<TimeSlot>>{};
  for (final s in sorted) {
    final local = s.time.toLocal();
    final key = DateTime(local.year, local.month, local.day);
    days.putIfAbsent(key, () => []).add(s);
  }
  return days.entries.toList();
}

List<int> leadingSlotIds(List<TimeSlot> slots) {
  if (slots.isEmpty) return const [];
  final max = slots.map((s) => s.voteCount).reduce((a, b) => a > b ? a : b);
  if (max == 0) return const [];
  return slots.where((s) => s.voteCount == max).map((s) => s.id).toList();
}

/// A few laps through every poster, ending on the pick
List<Suggestion> revealSequence(List<Suggestion> candidates, int selectedId, {int laps = 3}) {
  if (candidates.isEmpty) return const [];
  final seq = <Suggestion>[];
  for (var i = 0; i < laps; i++) {
    seq.addAll(candidates);
  }
  final idx = candidates.indexWhere((c) => c.id == selectedId);
  seq.addAll(candidates.sublist(0, (idx < 0 ? 0 : idx) + 1));
  return seq;
}

String timeLeft(DateTime? deadline, {DateTime? now}) {
  if (deadline == null) return '';
  final diff = deadline.difference(now ?? DateTime.now());
  if (diff.isNegative) return 'Deadline passed';
  if (diff.inHours < 24) {
    final h = diff.inHours < 1 ? 1 : diff.inHours;
    return '$h hour${h == 1 ? '' : 's'} left';
  }
  final d = diff.inDays;
  return '$d day${d == 1 ? '' : 's'} left';
}

String formatSeconds(num total) {
  final s = total < 0 ? 0 : total.floor();
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

String initials(String name) => name.isEmpty ? '?' : name.substring(0, name.length < 2 ? name.length : 2).toUpperCase();

String posterUrl(String? path, {String size = 'w342'}) {
  if (path == null || path.isEmpty) return '';
  // The web demo ships its own made-up posters next to the page.
  if (path.startsWith('/demo/')) return 'posters/${path.substring(6)}';
  return 'https://image.tmdb.org/t/p/$size$path';
}

/// Accepts a pasted link (https://host/join/TOKEN or reelsociety://join/TOKEN) or the token.
/// Tokens are case-sensitive, like Discord's.
String normalizeInviteCode(String raw) {
  final text = raw.trim();
  final fromLink = RegExp(r'/join/([0-9A-Za-z-]+)').firstMatch(text);
  final code = (fromLink != null ? fromLink.group(1)! : text).replaceAll(RegExp(r'[^0-9A-Za-z]'), '');
  return code.length > 32 ? code.substring(0, 32) : code;
}

/// The link without https://, for showing in a small space
String shortLink(String url) => url.replaceFirst(RegExp(r'^https?://'), '');

/// The link to share: the API's https link (shows a preview card in message apps),
/// or one built from the API address for an older server.
String inviteUrlFor(String code, String? inviteUrl, String apiOrigin) =>
    (inviteUrl != null && inviteUrl.isNotEmpty) ? inviteUrl : '$apiOrigin/join/$code';

String inviteMessage(String clubName, String url) => 'Join my movie club $clubName on Reel Society! $url';

/// One-tap share links. sms:?&body= opens Messages on iPhone and Google Messages on Android.
Map<String, Uri> shareLinks(String clubName, String url) {
  final text = Uri.encodeComponent(inviteMessage(clubName, url));
  return {
    'text': Uri.parse('sms:?&body=$text'),
    'whatsapp': Uri.parse('https://wa.me/?text=$text'),
    'messenger': Uri.parse('fb-messenger://share/?link=${Uri.encodeComponent(url)}'),
  };
}

/// Pulls the invite token out of reelsociety://join/TOKEN or https://host/join/TOKEN
String? inviteCodeFromUri(Uri uri) {
  final segments = [if (uri.host.isNotEmpty && uri.scheme != 'http' && uri.scheme != 'https') uri.host, ...uri.pathSegments];
  final g = segments.indexOf('guest');
  if (g >= 0 && g + 1 < segments.length) {
    final code = segments[g + 1].trim();
    return RegExp(r'^[A-Za-z0-9_-]{20,30}$').hasMatch(code) ? 'guest:$code' : null;
  }
  final i = segments.indexOf('join');
  if (i < 0 || i + 1 >= segments.length) return null;
  final code = segments[i + 1].trim();
  return RegExp(r'^[A-Za-z0-9]{4,32}$').hasMatch(code) ? code : null;
}

/// Club art: a fixed gradient per club picked from its name, same palette and
/// hash as the web app's clubArt().
const List<List<int>> clubArtPalette = [
  [0xFF027AC3, 0xFF0B2F4A],
  [0xFFFF5A5F, 0xFF4A1416],
  [0xFFF5B544, 0xFF4A3208],
  [0xFF3DD68C, 0xFF0D3B25],
  [0xFF8A8FF0, 0xFF22244A],
  [0xFFE8794A, 0xFF4A2010],
];

({int from, int to, String letters}) clubArt(String name) {
  var hash = 0;
  for (final unit in name.codeUnits) {
    hash = (hash * 31 + unit) & 0xFFFFFFFF;
  }
  final colors = clubArtPalette[hash % clubArtPalette.length];
  final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  var letters = words.length >= 2 ? words[0][0] + words[1][0] : (name.length >= 2 ? name.substring(0, 2) : name);
  if (letters.isEmpty) letters = '?';
  return (from: colors[0], to: colors[1], letters: letters.toUpperCase());
}

/// The movie night for the home banner: a picked movie you still need to watch,
/// then any picked movie, then a wheel that's waiting to spin
HomeNight? featuredNight(List<HomeNight> active) {
  if (active.isEmpty) return null;
  final picked = active.where((a) => a.picked).toList();
  if (picked.isEmpty) return active.first;
  return picked.firstWhere((a) => !a.meWatched, orElse: () => picked.first);
}

String homeLine(HomeNight night, {DateTime? now}) {
  if (night.status == 'collecting_suggestions') {
    return 'Suggesting · ${night.suggestionCount} of ${night.memberCount} in';
  }
  if (night.status == 'voting') return 'Voting on a time';
  final left = timeLeft(night.deadline, now: now);
  return left.isEmpty ? 'Watching' : 'Watching · $left';
}

/// A guest pass code from a pasted link like https://host/guest/CODE, or null
String? guestCodeFromText(String raw) {
  final m = RegExp(r'/guest/([A-Za-z0-9_-]{20,30})').firstMatch(raw.trim());
  return m?.group(1);
}
