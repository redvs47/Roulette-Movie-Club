import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';
import '../widgets/stars.dart';

/// Profile tab: Year in Review, every movie you've watched with your rating and
/// review, and the account links
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => ProfileScreenState();
}

class ProfileScreenState extends State<ProfileScreen> {
  List<WatchedMovie>? _watched;
  YearReview? _year;
  String? _error;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final api = context.read<ApiService>();
    try {
      final results = await Future.wait([api.getWatched(), api.getYear()]);
      if (!mounted) return;
      setState(() {
        _watched = results[0] as List<WatchedMovie>;
        _year = results[1] as YearReview;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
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

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthService>().user;
    final name = user?.username ?? '';
    final t = Theme.of(context).textTheme;
    final y = _year;
    final watched = _watched;
    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: load,
        child: ListView(
          padding: const EdgeInsets.all(AppSpace.lg),
          children: [
            Row(children: [
              CircleAvatar(
                radius: 32,
                backgroundColor: AppColors.warning,
                child: Text(name.isEmpty ? '?' : name[0].toUpperCase(),
                    style: TextStyle(color: AppColors.bg, fontWeight: FontWeight.w800, fontSize: 26)),
              ),
              const SizedBox(width: AppSpace.md),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(AppColors.current.headline(name), style: AppColors.current.displayStyle(30)),
                  if (y != null)
                    Text('${y.clubs.length} ${y.clubs.length == 1 ? 'club' : 'clubs'}',
                        style: TextStyle(color: AppColors.text2)),
                ]),
              ),
            ]),
            const SizedBox(height: AppSpace.lg),
            if (_error != null) ...[ErrorBanner(_error!, onRetry: load), const SizedBox(height: AppSpace.lg)],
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
                  if (y.clubs.isNotEmpty) ...[
                    const SizedBox(height: AppSpace.lg),
                    Text("Each Club's Year",
                        style: t.titleSmall?.copyWith(color: AppColors.text, fontWeight: FontWeight.w800)),
                    for (final c in y.clubs) ...[
                      Divider(color: AppColors.border, height: AppSpace.lg),
                      Text(c.name, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 2),
                      Text(_clubLine(c), style: TextStyle(color: AppColors.text2, fontSize: 13)),
                    ],
                  ],
                ]),
              ),
              const SizedBox(height: AppSpace.lg),
            ],
            SectionCard(
              title: watched == null ? 'Watched' : 'Watched (${watched.length})',
              child: watched == null
                  ? const Center(
                      child: Padding(padding: EdgeInsets.all(AppSpace.lg), child: CircularProgressIndicator()))
                  : watched.isEmpty
                      ? Text('Movies you watch with your clubs show up here, with your rating and review.',
                          style: TextStyle(color: AppColors.text2))
                      : Column(children: [
                          for (final m in watched) WatchedRow(movie: m, onTap: () => _openReview(m)),
                        ]),
            ),
            const SizedBox(height: AppSpace.lg),
            Card(
              child: Column(children: [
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
                ListTile(
                    leading: const Icon(Icons.logout),
                    title: const Text('Log Out'),
                    onTap: () => context.read<AuthService>().logout()),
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
