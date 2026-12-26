import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../util/genres.dart';
import '../widgets/avatar.dart';
import '../widgets/common.dart';
import '../widgets/stars.dart';

/// Someone else's profile: clubmates can always see it, others only with the link
class PersonScreen extends StatefulWidget {
  final String username;
  const PersonScreen({super.key, required this.username});

  @override
  State<PersonScreen> createState() => _PersonScreenState();
}

class _PersonScreenState extends State<PersonScreen> {
  Map<String, dynamic>? _p;
  String? _error;

  @override
  void initState() {
    super.initState();
    context.read<ApiService>().get('/people/${Uri.encodeComponent(widget.username)}').then((r) {
      if (mounted) setState(() => _p = Map<String, dynamic>.from(r));
    }).catchError((Object e) {
      if (mounted) setState(() => _error = e.toString());
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = _p;
    final at = p?['all_time'] is Map ? Map<String, dynamic>.from(p!['all_time']) : const <String, dynamic>{};
    return Scaffold(
      appBar: AppBar(title: Text(p == null ? 'Profile' : '${p['username']}')),
      body: p == null
          ? Center(child: _error != null ? Padding(padding: const EdgeInsets.all(AppSpace.lg), child: ErrorBanner(_error!)) : const CircularProgressIndicator())
          : ListView(padding: const EdgeInsets.all(AppSpace.lg), children: [
              Row(children: [
                AvatarView(avatar: p['avatar'] is Map ? Map<String, dynamic>.from(p['avatar']) : null, name: '${p['username']}', size: 64),
                const SizedBox(width: AppSpace.md),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(AppColors.current.headline('${p['username']}'), style: AppColors.current.displayStyle(28)),
                    Text('${p['watched']} movies rated', style: TextStyle(color: AppColors.text2)),
                  ]),
                ),
              ]),
              const SizedBox(height: AppSpace.lg),
              if (at['movie'] is Map || at['director'] is Map) ...[
                SectionCard(
                  title: 'All-Time Favorites',
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (at['movie'] is Map) Text('Movie: ${at['movie']['title']}', style: TextStyle(color: AppColors.text)),
                    if (at['director'] is Map) Text('Director: ${at['director']['name']}', style: TextStyle(color: AppColors.text)),
                    if (intList(at['favorite_genres']).isNotEmpty)
                      Text('Genres: ${intList(at['favorite_genres']).map(genreName).join(', ')}', style: TextStyle(color: AppColors.text)),
                  ]),
                ),
                const SizedBox(height: AppSpace.lg),
              ],
              if ((p['favorites'] as List? ?? []).isNotEmpty) ...[
                SectionCard(
                  title: 'Top 4 Favorites',
                  child: Row(children: [
                    for (final f in (p['favorites'] as List).take(4)) ...[
                      Expanded(child: Poster(path: f['poster_path'] as String?, title: '${f['title']}', size: 'w342')),
                      const SizedBox(width: AppSpace.sm),
                    ],
                  ]),
                ),
                const SizedBox(height: AppSpace.lg),
              ],
              SectionCard(
                title: 'Reviews',
                child: (p['reviews'] as List? ?? []).isEmpty
                    ? Text('No reviews yet.', style: TextStyle(color: AppColors.text2))
                    : Column(children: [
                        for (final r in p['reviews'] as List)
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Poster(path: r['poster_path'] as String?, title: '', width: 40, size: 'w92'),
                            title: Text('${r['movie_title']}'),
                            subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              StarRow((r['stars'] as num).toInt()),
                              if ((r['review'] ?? '').toString().isNotEmpty) Text('${r['review']}'),
                            ]),
                          ),
                      ]),
              ),
            ]),
    );
  }
}
