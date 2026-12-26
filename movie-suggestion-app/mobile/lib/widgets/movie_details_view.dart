import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/models.dart';
import '../theme/app_theme.dart';
import 'common.dart';

/// Cast, crew, trailer and where to watch, from the TMDB details response
class MovieDetailsView extends StatelessWidget {
  final MovieSession session;
  final Map<String, dynamic>? details;
  final Map<String, dynamic>? providers;
  final bool unavailable;

  const MovieDetailsView({super.key, required this.session, this.details, this.providers, this.unavailable = false});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    if (unavailable) {
      return SectionCard(
        title: session.selectedMovieTitle,
        subtitle: "Cast, crew and streaming info come from TMDB, which isn't reachable right now.",
        child: Text(session.overview ?? '', style: TextStyle(color: AppColors.text2)),
      );
    }
    final d = details;
    if (d == null) return const Padding(padding: EdgeInsets.all(AppSpace.xxl), child: Center(child: CircularProgressIndicator()));

    final cast = (d['cast'] as List?) ?? const [];
    final crew = (d['crew'] as List?) ?? const [];
    final directors = crew.where((c) => c['job'] == 'Director').map((c) => c['name']).join(', ');
    final writers = crew.where((c) => c['job'] == 'Writer').map((c) => c['name']).join(', ');
    final trailer = d['trailer'];
    final runtime = d['runtime'] is int ? d['runtime'] as int : null;
    final vote = d['vote_average'] is num ? (d['vote_average'] as num).toDouble() : null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if ((d['tagline'] ?? '').toString().isNotEmpty) ...[
              Text(d['tagline'], style: TextStyle(color: AppColors.accentText, fontStyle: FontStyle.italic)),
              const SizedBox(height: AppSpace.sm),
            ],
            Text(d['overview'] ?? ''),
            const SizedBox(height: AppSpace.md),
            Wrap(spacing: AppSpace.sm, runSpacing: AppSpace.sm, children: [
              if (vote != null && vote > 0) StatusPill('★ ${vote.toStringAsFixed(1)} on TMDB'),
              if (runtime != null && runtime > 0) StatusPill('${runtime ~/ 60}h ${runtime % 60}m'),
              if (d['release_date'] != null) StatusPill(d['release_date'].toString()),
            ]),
            if (trailer is Map && trailer['key'] != null) ...[
              const SizedBox(height: AppSpace.md),
              OutlinedButton.icon(
                icon: const Icon(Icons.play_arrow),
                label: const Text('Watch the Trailer'),
                onPressed: () => launchUrl(Uri.parse('https://www.youtube.com/watch?v=${trailer['key']}'), mode: LaunchMode.externalApplication),
              ),
            ],
          ]),
        ),
        const SizedBox(height: AppSpace.lg),
        SectionCard(title: 'Where to Watch', child: _Providers(providers)),
        if (cast.isNotEmpty) ...[
          const SizedBox(height: AppSpace.xl),
          Text('Cast', style: t.titleLarge),
          const SizedBox(height: AppSpace.md),
          SizedBox(
            height: 160,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: cast.length,
              separatorBuilder: (_, __) => const SizedBox(width: AppSpace.md),
              itemBuilder: (_, i) {
                final p = cast[i] as Map;
                return SizedBox(
                  width: 92,
                  child: Column(children: [
                    ClipOval(
                      child: SizedBox(
                        width: 84,
                        height: 84,
                        child: p['profile_path'] != null
                            ? Image.network(p['profile_path'], fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: (_, __, ___) => Avatar(p['name'] ?? '', size: 84))
                            : Avatar(p['name'] ?? '', size: 84),
                      ),
                    ),
                    const SizedBox(height: AppSpace.xs),
                    Text(p['name'] ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                    Text(p['character'] ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: AppColors.text3, fontSize: 12)),
                  ]),
                );
              },
            ),
          ),
        ],
        if (directors.isNotEmpty || writers.isNotEmpty) ...[
          const SizedBox(height: AppSpace.lg),
          SectionCard(
            title: 'Crew',
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (directors.isNotEmpty) Text('Directed by $directors'),
              if (writers.isNotEmpty) ...[const SizedBox(height: AppSpace.xs), Text('Written by $writers')],
            ]),
          ),
        ],
      ],
    );
  }
}

class _Providers extends StatelessWidget {
  final Map<String, dynamic>? providers;

  const _Providers(this.providers);

  static String _price(Map prov) => prov['price'] is num ? ' · \$${(prov['price'] as num).toStringAsFixed(2)}' : '';

  @override
  Widget build(BuildContext context) {
    final p = providers;
    final groups = <String, List>{
      'Streaming': (p?['flatrate'] as List?) ?? const [],
      'Free': (p?['free'] as List?) ?? const [],
      'Rent': (p?['rent'] as List?) ?? const [],
      'Buy': (p?['buy'] as List?) ?? const [],
    }..removeWhere((_, v) => v.isEmpty);
    if (groups.isEmpty) {
      return Text('No streaming options listed for your region yet.', style: TextStyle(color: AppColors.text2));
    }
    final watchmode = p?['source'] == 'watchmode';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final entry in groups.entries) ...[
          Text(entry.key, style: TextStyle(color: AppColors.text3, fontSize: 13)),
          const SizedBox(height: AppSpace.xs),
          Wrap(
            spacing: AppSpace.sm,
            runSpacing: AppSpace.sm,
            children: entry.value.map<Widget>((prov) {
              final url = prov['web_url'] is String ? Uri.tryParse(prov['web_url'] as String) : null;
              final label = Text('${prov['name'] ?? ''}${_price(prov)}');
              final avatar = prov['logo_url'] != null
                  ? ClipOval(child: Image.network(prov['logo_url'], width: 24, height: 24, excludeFromSemantics: true, errorBuilder: (_, __, ___) => const SizedBox()))
                  : null;
              if (url != null && url.scheme == 'https') {
                return ActionChip(
                  avatar: avatar,
                  label: label,
                  onPressed: () => launchUrl(url, mode: LaunchMode.externalApplication),
                );
              }
              return Chip(avatar: avatar, label: label);
            }).toList(),
          ),
          const SizedBox(height: AppSpace.md),
        ],
        if (watchmode)
          InkWell(
            onTap: () => launchUrl(Uri.parse('https://www.watchmode.com/'), mode: LaunchMode.externalApplication),
            child: Text.rich(TextSpan(style: TextStyle(color: AppColors.text3, fontSize: 12), children: [
              const TextSpan(text: 'Streaming data from '),
              TextSpan(text: 'Watchmode', style: TextStyle(color: AppColors.accentText, decoration: TextDecoration.underline)),
              const TextSpan(text: '.'),
            ])),
          )
        else
          Text('Streaming data from JustWatch, through TMDB.', style: TextStyle(color: AppColors.text3, fontSize: 12)),
      ],
    );
  }
}
