import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../util/genres.dart';
import '../widgets/avatar.dart';
import '../widgets/common.dart';
import '../widgets/movie_search_sheet.dart';
import '../widgets/share_cards.dart';
import '../widgets/stars.dart';
import '../widgets/tastes_editor.dart';
import 'privacy_screen.dart';

/// Profile tab: who you are to your clubs, all-time favorites, Top 4, stats,
/// Year in Review, taste match, badges, watchlist, everything you've watched
/// with your rating and review, Letterboxd, Privacy & Safety, and account links
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => ProfileScreenState();
}

class ProfileScreenState extends State<ProfileScreen> {
  List<WatchedMovie>? _watched;
  YearReview? _year;
  Map<String, dynamic>? _profile;
  String? _error;
  String? _note;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final api = context.read<ApiService>();
    try {
      final results = await Future.wait([api.getWatched(), api.getYear(), api.get('/me/profile')]);
      if (!mounted) return;
      setState(() {
        _watched = results[0] as List<WatchedMovie>;
        _year = results[1] as YearReview;
        _profile = Map<String, dynamic>.from(results[2] as Map);
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _run(Future<void> Function() fn) async {
    try {
      await fn();
      await load();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  void _openReview(WatchedMovie m) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      builder: (ctx) => ReviewSheet(
          movie: m,
          onOpenNight: () {
            Navigator.pop(ctx);
            Navigator.pushNamed(context, '/session/${m.sessionId}').then((_) => load());
          }),
    );
  }

  void _editProfile() {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => Scaffold(
        appBar: AppBar(title: const Text('Edit Profile')),
        body: ListView(padding: const EdgeInsets.all(AppSpace.lg), children: const [
          NameSetting(),
          SizedBox(height: AppSpace.lg),
          TastesEditor(),
          SizedBox(height: AppSpace.xl),
        ]),
      ),
    ));
  }

  Future<void> _shareYear(User user) async {
    final shareYear = yearCardYear();
    if (shareYear == null) return;
    final api = context.read<ApiService>();
    final y = shareYear == _year?.year ? _year! : await api.getYear(year: shareYear);
    final fav = user.allTime['movie'] is Map ? Map<String, dynamic>.from(user.allTime['movie']) : null;
    if (!mounted) return;
    await showShareCard(
      context,
      fileName: 'reel-society-${y.year}.png',
      title: 'My ${y.year} in movies',
      card: YearCard(YearCardData(
        name: user.name,
        year: y.year,
        watched: y.watchedCount,
        average: y.averageRating,
        picks: y.picks,
        top: [for (final t in y.topRated) (t.title, t.posterPath, t.stars ?? 0)],
        genre: y.favoriteGenre,
        director: y.topDirector,
        favorite: fav == null ? null : ('${fav['title']}', fav['poster_path'] as String?, fav['release_year']?.toString()),
      )),
    );
  }

  Future<void> _editFavorites(List<Map<String, dynamic>> list) async {
    final m = await MovieSearchSheet.show(context, hint: 'Search for a favorite');
    if (m == null || list.any((f) => f['tmdb_id'] == m.tmdbId) || list.length >= 4) return;
    await _saveFavorites([...list, {'tmdb_id': m.tmdbId, 'title': m.title, 'poster_path': m.posterPath, 'release_year': m.releaseYear}]);
  }

  Future<void> _saveFavorites(List<Map<String, dynamic>> list) => _run(() async {
        await context.read<ApiService>().put('/me/favorites', {
          'favorites': [for (final f in list) {'tmdbId': f['tmdb_id'], 'title': f['title'], 'posterPath': f['poster_path'], 'releaseYear': f['release_year']}]
        });
      });

  Future<void> _suggestFromWatchlist(Map<String, dynamic> item) async {
    final api = context.read<ApiService>();
    final home = await api.getHome();
    final nights = home.active.where((n) => n.status == 'collecting_suggestions').toList();
    if (!mounted) return;
    if (nights.isEmpty) {
      setState(() => _note = 'None of your clubs is taking suggestions right now.');
      return;
    }
    final pick = await showModalBottomSheet<int>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(title: Text('Suggest ${item['title']} for…', style: const TextStyle(fontWeight: FontWeight.w800))),
          for (final n in nights) ListTile(title: Text(n.groupName), onTap: () => Navigator.pop(ctx, n.sessionId)),
        ]),
      ),
    );
    if (pick == null) return;
    await _run(() async {
      await api.post('/sessions/$pick/suggestions', {
        'movieTitle': item['title'], 'tmdbId': item['tmdb_id'], 'posterPath': item['poster_path'], 'releaseYear': item['release_year'],
      });
      if (mounted) setState(() => _note = 'You suggested ${item['title']}.');
    });
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthService>().user;
    if (user == null) return const SizedBox.shrink();
    final t = Theme.of(context).textTheme;
    final y = _year;
    final watched = _watched;
    final p = _profile;
    final at = user.allTime;
    final head = TextStyle(color: AppColors.text, fontWeight: FontWeight.w700);
    final sub = TextStyle(color: AppColors.text2, fontSize: 13);
    final favs = p == null ? <Map<String, dynamic>>[] : [for (final f in (p['favorites'] as List? ?? [])) Map<String, dynamic>.from(f)];
    final stats = p?['stats'] is Map ? Map<String, dynamic>.from(p!['stats']) : null;
    final tasteMatch = p == null ? const [] : (p['taste_match'] as List? ?? []);
    final badges = p == null ? const [] : (p['badges'] as List? ?? []);
    final watchlist = p == null ? const [] : (p['watchlist'] as List? ?? []);
    final lb = p?['letterboxd'] is Map ? Map<String, dynamic>.from(p!['letterboxd']) : null;
    final shareYear = yearCardYear();

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: load,
        child: ListView(
          padding: const EdgeInsets.all(AppSpace.lg),
          children: [
            Row(children: [
              AvatarView(avatar: user.avatar, name: user.name, size: 64),
              const SizedBox(width: AppSpace.md),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(AppColors.current.headline(user.name), style: AppColors.current.displayStyle(30)),
                  Text(
                    [if (user.showRealName) '@${user.username}', if (y != null) '${y.clubs.length} ${y.clubs.length == 1 ? 'club' : 'clubs'}'].join(' · '),
                    style: TextStyle(color: AppColors.text2),
                  ),
                ]),
              ),
              TextButton(onPressed: _editProfile, child: const Text('Edit Profile')),
            ]),
            const SizedBox(height: AppSpace.lg),
            if (_error != null) ...[ErrorBanner(_error!, onRetry: load), const SizedBox(height: AppSpace.lg)],
            if (_note != null) ...[Text(_note!, style: TextStyle(color: AppColors.success)), const SizedBox(height: AppSpace.md)],
            if (at['movie'] != null || at['director'] != null || intList(at['favorite_genres']).isNotEmpty) ...[
              SectionCard(
                title: 'All-Time Favorites',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (at['movie'] is Map) _KeyValue('Movie', '${at['movie']['title']}'),
                  if (at['director'] is Map) _KeyValue('Director', '${at['director']['name']}'),
                  if (intList(at['favorite_genres']).isNotEmpty) _KeyValue('Genres', intList(at['favorite_genres']).map(genreName).join(', ')),
                ]),
              ),
              const SizedBox(height: AppSpace.lg),
            ],
            if (p != null) ...[
              SectionCard(
                title: 'Top 4 Favorites',
                child: Column(children: [
                  Row(children: [
                    for (var i = 0; i < 4; i++) ...[
                      if (i > 0) const SizedBox(width: AppSpace.sm),
                      Expanded(
                        child: i < favs.length
                            ? Semantics(
                                label: tr('${favs[i]['title']}. Double tap to remove it from your favorites.'),
                                button: true,
                                child: InkWell(
                                  onTap: () async {
                                    final ok = await confirmDialog(context, 'Remove ${favs[i]['title']} from your favorites?', 'Remove');
                                    if (ok) await _saveFavorites([...favs]..removeAt(i));
                                  },
                                  child: Poster(path: favs[i]['poster_path'] as String?, title: '${favs[i]['title']}', size: 'w342'),
                                ),
                              )
                            : Semantics(
                                button: true,
                                label: tr('Add a favorite'),
                                child: InkWell(
                                  onTap: () => _editFavorites(favs),
                                  child: AspectRatio(
                                    aspectRatio: 2 / 3,
                                    child: Container(
                                      decoration: BoxDecoration(border: Border.all(color: AppColors.border), borderRadius: BorderRadius.circular(AppRadius.sm)),
                                      child: Icon(Icons.add, color: AppColors.text3),
                                    ),
                                  ),
                                ),
                              ),
                      ),
                    ],
                  ]),
                  const SizedBox(height: AppSpace.sm),
                  Text(favs.isEmpty ? 'Pin four movies that show your taste at a glance.' : 'Tap a poster to remove it, or + to add one.', style: sub),
                ]),
              ),
              const SizedBox(height: AppSpace.lg),
            ],
            if (stats != null) ...[
              SectionCard(
                title: 'Stats',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    _Stat('${stats['watched']}', 'Watched'),
                    const SizedBox(width: AppSpace.sm),
                    _Stat(stats['average_rating']?.toString() ?? '–', 'Average rating'),
                  ]),
                  const SizedBox(height: AppSpace.sm),
                  if (stats['top_director'] is Map) _KeyValue('Most-watched director', '${stats['top_director']['name']}'),
                  Text(
                    (stats['favorite_genres'] as List? ?? []).isEmpty
                        ? 'Your most-watched genres show up once you watch a few movies.'
                        : 'Most-watched genres: ${(stats['favorite_genres'] as List).map((g) => g['name']).join(', ')}',
                    style: sub,
                  ),
                ]),
              ),
              const SizedBox(height: AppSpace.lg),
            ],
            if (y != null) ...[
              SectionCard(
                title: 'Your ${y.year} Year in Review',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    _Stat('${y.watchedCount}', 'Watched'),
                    const SizedBox(width: AppSpace.sm),
                    _Stat(y.averageRating?.toString() ?? '–', 'Your average'),
                    const SizedBox(width: AppSpace.sm),
                    _Stat('${y.picks}', 'Your picks'),
                  ]),
                  const SizedBox(height: AppSpace.sm),
                  if (shareYear != null)
                    ElevatedButton.icon(onPressed: () => _shareYear(user), icon: const Icon(Icons.ios_share), label: Text('Share $shareYear Card'))
                  else
                    Text('Your shareable Year in Review card opens up in December.', style: sub),
                  if (y.clubs.isNotEmpty) ...[
                    const SizedBox(height: AppSpace.lg),
                    Text("Each Club's Year", style: t.titleSmall?.copyWith(color: AppColors.text, fontWeight: FontWeight.w800)),
                    for (final c in y.clubs) ...[
                      Divider(color: AppColors.border, height: AppSpace.lg),
                      Text(c.name, style: head),
                      const SizedBox(height: 2),
                      Text(_clubLine(c), style: sub),
                    ],
                  ],
                ]),
              ),
              const SizedBox(height: AppSpace.lg),
            ],
            if (p != null) ...[
              SectionCard(
                title: 'Taste Match',
                child: tasteMatch.isEmpty
                    ? Text('Rate ${p['taste_match_min'] ?? 3} movies that a clubmate also rated to see how your tastes line up.', style: sub)
                    : Column(children: [
                        for (final m in tasteMatch)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 6),
                            child: Semantics(
                              label: '${m['username']}: ${m['match']} percent taste match over ${m['shared']} movies',
                              child: ExcludeSemantics(
                                child: Row(children: [
                                  Expanded(flex: 3, child: Text('${m['username']}', overflow: TextOverflow.ellipsis, style: head)),
                                  Expanded(
                                    flex: 4,
                                    child: ClipRRect(
                                      borderRadius: BorderRadius.circular(5),
                                      child: LinearProgressIndicator(
                                          value: ((m['match'] as num?) ?? 0).clamp(0, 100) / 100,
                                          minHeight: 9,
                                          backgroundColor: AppColors.surface3,
                                          color: AppColors.highlight),
                                    ),
                                  ),
                                  SizedBox(width: 52, child: Text('${m['match']}%', textAlign: TextAlign.end, style: head)),
                                ]),
                              ),
                            ),
                          ),
                      ]),
              ),
              const SizedBox(height: AppSpace.lg),
              SectionCard(
                title: 'Badges',
                child: Wrap(spacing: AppSpace.sm, runSpacing: AppSpace.sm, children: [
                  for (final b in badges)
                    Semantics(
                      label: '${tr('${b['name']}')}. ${tr('${b['description']}')}. ${tr(b['earned'] == true ? 'Earned' : 'Not earned yet')}',
                      child: ExcludeSemantics(
                        child: Opacity(
                          opacity: b['earned'] == true ? 1 : 0.5,
                          child: Container(
                            width: 150,
                            padding: const EdgeInsets.all(AppSpace.sm),
                            decoration: BoxDecoration(
                              color: AppColors.surface2,
                              borderRadius: BorderRadius.circular(AppRadius.md),
                              border: Border.all(color: b['earned'] == true ? AppColors.accent : AppColors.border),
                            ),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Icon(b['earned'] == true ? Icons.star_rounded : Icons.star_outline_rounded, color: AppColors.highlight),
                              Text('${b['name']}', style: head),
                              Text('${b['description']}', style: TextStyle(color: AppColors.text2, fontSize: 12)),
                            ]),
                          ),
                        ),
                      ),
                    ),
                ]),
              ),
              const SizedBox(height: AppSpace.lg),
              SectionCard(
                title: watchlist.isEmpty ? 'Watchlist' : 'Watchlist (${watchlist.length})',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  OutlinedButton.icon(
                    icon: const Icon(Icons.add),
                    label: const Text('Add a Movie'),
                    onPressed: () async {
                      final m = await MovieSearchSheet.show(context, hint: 'Add a movie to your watchlist');
                      if (m == null) return;
                      await _run(() async {
                        await context.read<ApiService>().post('/me/watchlist', {'tmdbId': m.tmdbId, 'title': m.title, 'posterPath': m.posterPath, 'releaseYear': m.releaseYear});
                      });
                    },
                  ),
                  if (watchlist.isEmpty) ...[const SizedBox(height: AppSpace.sm), Text('Movies you want to see, ready to suggest in any club.', style: sub)],
                  for (final w in watchlist)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: AppSpace.xs),
                      child: Row(children: [
                        Poster(path: w['poster_path'] as String?, title: '${w['title']}', width: 40, size: 'w92'),
                        const SizedBox(width: AppSpace.sm),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${w['title']}${w['release_year'] != null ? ' (${w['release_year']})' : ''}', style: head),
                            if (w['source'] == 'letterboxd') Text('From Letterboxd', style: sub),
                          ]),
                        ),
                        if (w['tmdb_id'] != null) ...[
                          TextButton(onPressed: () => _suggestFromWatchlist(Map<String, dynamic>.from(w)), child: const Text('Suggest')),
                          IconButton(
                            tooltip: tr('Remove ${w['title']}'),
                            icon: const Icon(Icons.close),
                            onPressed: () => _run(() async => context.read<ApiService>().delete('/me/watchlist/${w['tmdb_id']}')),
                          ),
                        ],
                      ]),
                    ),
                ]),
              ),
              const SizedBox(height: AppSpace.lg),
            ],
            SectionCard(
              title: watched == null ? 'Watched' : 'Watched (${watched.length})',
              child: watched == null
                  ? const Center(child: Padding(padding: EdgeInsets.all(AppSpace.lg), child: CircularProgressIndicator()))
                  : watched.isEmpty
                      ? Text('Movies you watch with your clubs show up here, with your rating and review.', style: TextStyle(color: AppColors.text2))
                      : Column(children: [for (final m in watched) WatchedRow(movie: m, onTap: () => _openReview(m))]),
            ),
            const SizedBox(height: AppSpace.lg),
            if (lb != null) ...[
              SectionCard(
                title: 'From Letterboxd',
                child: Text(
                  (lb['watched'] ?? 0) == 0 && (lb['watchlist'] ?? 0) == 0
                      ? 'Bring in your Letterboxd history from your Profile on the Reel Society website.'
                      : '${lb['watched']} watched, ${lb['rated']} rated, ${lb['watchlist']} on your watchlist. Only you see these, and they never stop anyone suggesting a movie. To import again, use the website.',
                  style: sub,
                ),
              ),
              const SizedBox(height: AppSpace.lg),
            ],
            Card(
              child: Column(children: [
                ListTile(
                    leading: const Icon(Icons.shield_outlined),
                    title: const Text('Privacy & Safety'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PrivacyScreen()))),
                ListTile(
                    leading: const Icon(Icons.settings_outlined),
                    title: const Text('Settings'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.pushNamed(context, '/settings')),
                ListTile(
                    leading: const Icon(Icons.info_outline),
                    title: const Text('About Reel Society'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.pushNamed(context, '/about')),
                ListTile(leading: const Icon(Icons.logout), title: const Text('Log Out'), onTap: () => context.read<AuthService>().logout()),
              ]),
            ),
            const SizedBox(height: AppSpace.xl),
          ],
        ),
      ),
    );
  }

  String _clubLine(ClubYear c) => [
        '${c.movies} ${c.movies == 1 ? 'movie' : 'movies'}',
        if (c.average != null) 'average ${c.average}',
        if (c.bestPicker != null) 'best picks: ${c.bestPicker} (${c.bestPickerAverage})',
        if (c.topMovie != null) 'top rated: ${c.topMovie}',
      ].join(' · ');
}

class _KeyValue extends StatelessWidget {
  final String label;
  final String value;
  const _KeyValue(this.label, this.value);

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: AppSpace.sm),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: TextStyle(color: AppColors.text2, fontSize: 12)),
          Text(value, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700, fontSize: 15)),
        ]),
      );
}

/// A yes-or-no question before something that can't be taken back
Future<bool> confirmDialog(BuildContext context, String message, String yes, {bool danger = false}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      content: Text(message),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        TextButton(
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(yes, style: danger ? TextStyle(color: AppColors.danger, fontWeight: FontWeight.w800) : null),
        ),
      ],
    ),
  );
  return r == true;
}

class _Stat extends StatelessWidget {
  final String value;
  final String label;
  const _Stat(this.value, this.label);

  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(AppSpace.md),
          decoration: BoxDecoration(
            color: AppColors.surface2,
            border: Border.all(color: AppColors.border),
            borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(value, style: AppColors.current.displayStyle(26)),
            const SizedBox(height: 2),
            Text(label, style: TextStyle(color: AppColors.text2, fontSize: 12)),
          ]),
        ),
      );
}

/// One watched movie: poster, title, club and date, your stars and the start of your review
class WatchedRow extends StatelessWidget {
  final WatchedMovie movie;
  final VoidCallback onTap;
  const WatchedRow({super.key, required this.movie, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final m = movie;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpace.sm),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Poster(path: m.posterPath, title: m.title, width: 52, size: 'w92'),
          const SizedBox(width: AppSpace.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(m.title, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700, fontSize: 15)),
              Text('${m.groupName} · ${shortDate(m.watchedAt)}',
                  style: TextStyle(color: AppColors.text2, fontSize: 13)),
              const SizedBox(height: 4),
              m.stars == null
                  ? Text('Not rated yet', style: TextStyle(color: AppColors.text3, fontSize: 13))
                  : StarRow(m.stars!),
              if ((m.review ?? '').isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(m.review!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: AppColors.text2)),
              ],
            ]),
          ),
          Icon(Icons.chevron_right, color: AppColors.text3),
        ]),
      ),
    );
  }
}

/// The pop-up with your full review of one movie
class ReviewSheet extends StatelessWidget {
  final WatchedMovie movie;
  final VoidCallback onOpenNight;
  const ReviewSheet({super.key, required this.movie, required this.onOpenNight});

  @override
  Widget build(BuildContext context) {
    final m = movie;
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.md, AppSpace.lg, AppSpace.lg),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Center(
              child: Container(
                  width: 40,
                  height: 5,
                  decoration: BoxDecoration(color: AppColors.surface3, borderRadius: BorderRadius.circular(3))),
            ),
            const SizedBox(height: AppSpace.lg),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Poster(path: m.posterPath, title: m.title, width: 84, size: 'w185'),
              const SizedBox(width: AppSpace.md),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(m.title, style: AppColors.current.displayStyle(26)),
                  const SizedBox(height: 4),
                  Text(
                    [m.groupName, shortDate(m.watchedAt), if (m.pickedBy != null) 'picked by ${m.pickedBy}']
                        .join(' · '),
                    style: TextStyle(color: AppColors.text2, fontSize: 13),
                  ),
                  const SizedBox(height: AppSpace.sm),
                  m.stars == null
                      ? Text('Not rated yet', style: TextStyle(color: AppColors.text3))
                      : StarRow(m.stars!, size: 22),
                ]),
              ),
            ]),
            const SizedBox(height: AppSpace.lg),
            Text(
              (m.review ?? '').isEmpty ? "You didn't write a review for this one." : m.review!,
              style: TextStyle(
                  color: (m.review ?? '').isEmpty ? AppColors.text2 : AppColors.text, fontSize: 16, height: 1.4),
            ),
            const SizedBox(height: AppSpace.xl),
            Row(children: [
              Expanded(
                  child:
                      OutlinedButton(onPressed: onOpenNight, child: Text(m.stars == null ? 'Rate It' : 'Edit Review'))),
              const SizedBox(width: AppSpace.sm),
              Expanded(child: ElevatedButton(onPressed: () => Navigator.pop(context), child: const Text('Close'))),
            ]),
          ]),
        ),
      ),
    );
  }
}
