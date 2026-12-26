import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../screens/person_screen.dart';
import '../screens/profile_screen.dart' show confirmDialog;
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../util/genres.dart';
import 'avatar.dart';
import 'common.dart';
import 'movie_search_sheet.dart';
import 'stars.dart';

const _decades = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

/// The club's themed month: what it is, movies that fit, and (for the leader) setting it
class ThemePanel extends StatefulWidget {
  final ClubPage page;
  final VoidCallback onChanged;
  const ThemePanel({super.key, required this.page, required this.onChanged});

  @override
  State<ThemePanel> createState() => _ThemePanelState();
}

class _ThemePanelState extends State<ThemePanel> {
  Map<String, dynamic>? _ideas;
  String? _loadedFor;

  Map<String, dynamic>? get _theme {
    final g = widget.page.raw['group'];
    return g is Map && g['theme'] is Map ? Map<String, dynamic>.from(g['theme']) : null;
  }

  void _loadIdeas() {
    final t = _theme;
    final key = t == null ? null : '${t['kind']}:${t['value']}';
    if (key == _loadedFor) return;
    _loadedFor = key;
    if (t == null) {
      _ideas = null;
      return;
    }
    context.read<ApiService>().get('/groups/${widget.page.id}/theme/suggestions').then((r) {
      if (mounted) setState(() => _ideas = Map<String, dynamic>.from(r));
    }).catchError((_) {});
  }

  Future<void> _edit() async {
    final clubGenres = (widget.page.raw['favorite_genres'] as List? ?? []).map((g) => '${g['name']}').toList();
    final result = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColors.surface,
      builder: (_) => _ThemeSheet(clubGenres: clubGenres),
    );
    if (result == null || !mounted) return;
    try {
      await context.read<ApiService>().put('/groups/${widget.page.id}/theme', result);
      widget.onChanged();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _suggest(Map<String, dynamic> m) async {
    final a = widget.page.active;
    if (a == null) return;
    try {
      await context.read<ApiService>().post('/sessions/${a.id}/suggestions', {
        'movieTitle': m['title'], 'tmdbId': m['tmdb_id'], 'posterPath': m['poster_path'], 'releaseYear': m['release_year'],
      });
      if (mounted) showMessage(context, 'You suggested ${m['title']}.');
      widget.onChanged();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    _loadIdeas();
    final t = _theme;
    final leader = widget.page.isLeader;
    if (t == null && !leader) return const SizedBox.shrink();
    final until = t == null ? null : parseServerTime(t['until']);
    final collecting = widget.page.active?.status == 'collecting_suggestions';
    final movies = (_ideas?['movies'] as List? ?? []).map((m) => Map<String, dynamic>.from(m)).toList();
    return SectionCard(
      title: 'Themed Month',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(t == null ? 'No Theme Yet' : '${t['label']}', style: AppColors.current.displayStyle(24)),
        const SizedBox(height: 4),
        Text(
          t == null
              ? 'Pick a genre, a decade or a director for the month, and the app suggests movies that fit.'
              : 'Until ${until == null ? '' : shortDate(until)}. Only movies that fit can be suggested.',
          style: TextStyle(color: AppColors.text2, fontSize: 13),
        ),
        if (leader) ...[
          const SizedBox(height: AppSpace.sm),
          Wrap(spacing: 8, children: [
            OutlinedButton(onPressed: _edit, child: Text(t == null ? 'Set a Theme' : 'Change')),
            if (t != null)
              TextButton(
                onPressed: () async {
                  await context.read<ApiService>().put('/groups/${widget.page.id}/theme', {});
                  widget.onChanged();
                },
                child: const Text('End Theme'),
              ),
          ]),
        ],
        if (t != null && _ideas?['note'] != null) ...[
          const SizedBox(height: AppSpace.sm),
          Text('Movie ideas show up here once the server has a TMDB key.', style: TextStyle(color: AppColors.text3, fontSize: 13)),
        ],
        if (movies.isNotEmpty) ...[
          const SizedBox(height: AppSpace.md),
          Text('Movies That Fit', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800)),
          const SizedBox(height: AppSpace.sm),
          SizedBox(
            height: collecting ? 250 : 210,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: movies.length > 12 ? 12 : movies.length,
              separatorBuilder: (_, __) => const SizedBox(width: AppSpace.sm),
              itemBuilder: (_, i) {
                final m = movies[i];
                return SizedBox(
                  width: 110,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Poster(path: m['poster_path'] as String?, title: '${m['title']}', width: 110, size: 'w185'),
                    const SizedBox(height: 4),
                    Text('${m['title']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700, fontSize: 12)),
                    if (collecting) TextButton(onPressed: () => _suggest(m), child: const Text('Suggest This')),
                  ]),
                );
              },
            ),
          ),
        ],
      ]),
    );
  }
}

class _ThemeSheet extends StatefulWidget {
  final List<String> clubGenres;
  const _ThemeSheet({required this.clubGenres});

  @override
  State<_ThemeSheet> createState() => _ThemeSheetState();
}

class _ThemeSheetState extends State<_ThemeSheet> {
  String _kind = 'genre';
  int? _value;
  (int, String)? _director;
  late DateTime _until = DateTime(DateTime.now().year, DateTime.now().month + 1, 0, 23, 59);

  @override
  Widget build(BuildContext context) {
    final ready = _kind == 'director' ? _director != null : _value != null;
    return Padding(
      padding: EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.lg, AppSpace.lg, MediaQuery.of(context).viewInsets.bottom + AppSpace.lg),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Text('Set a Theme', style: AppColors.current.displayStyle(26)),
          const SizedBox(height: AppSpace.md),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'genre', label: Text('Genre')),
              ButtonSegment(value: 'decade', label: Text('Decade')),
              ButtonSegment(value: 'director', label: Text('Director')),
            ],
            selected: {_kind},
            onSelectionChanged: (s) => setState(() {
              _kind = s.first;
              _value = null;
              _director = null;
            }),
          ),
          const SizedBox(height: AppSpace.md),
          if (_kind == 'genre') ...[
            if (widget.clubGenres.isNotEmpty) Text('Your club loves: ${widget.clubGenres.join(', ')}', style: TextStyle(color: AppColors.text2, fontSize: 13)),
            const SizedBox(height: AppSpace.sm),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final g in genres) ChoiceChip(label: Text(g.$2), selected: _value == g.$1, onSelected: (_) => setState(() => _value = g.$1)),
            ]),
          ],
          if (_kind == 'decade')
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final d in _decades) ChoiceChip(label: Text('${d}s'), selected: _value == d, onSelected: (_) => setState(() => _value = d)),
            ]),
          if (_kind == 'director')
            _director == null
                ? OutlinedButton.icon(
                    icon: const Icon(Icons.search),
                    label: const Text('Pick a Director'),
                    onPressed: () async {
                      final d = await DirectorSearchSheet.show(context);
                      if (d != null) setState(() => _director = d);
                    },
                  )
                : Row(children: [
                    Expanded(child: Text(_director!.$2, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800))),
                    TextButton(onPressed: () => setState(() => _director = null), child: const Text('Change')),
                  ]),
          const SizedBox(height: AppSpace.md),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Ends On'),
            subtitle: Text(shortDate(_until)),
            trailing: const Icon(Icons.calendar_today_outlined),
            onTap: () async {
              final d = await showDatePicker(context: context, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 365)), initialDate: _until);
              if (d != null) setState(() => _until = DateTime(d.year, d.month, d.day, 23, 59));
            },
          ),
          const SizedBox(height: AppSpace.md),
          ElevatedButton(
            onPressed: !ready
                ? null
                : () => Navigator.pop(context, {
                      'kind': _kind,
                      'value': _kind == 'director' ? _director!.$1 : _value,
                      if (_kind == 'director') 'label': _director!.$2,
                      'until': _until.toUtc().toIso8601String(),
                    }),
            child: const Text('Save Theme'),
          ),
        ]),
      ),
    );
  }
}

/// Highest and lowest rated movies ever, and whose picks score best
class HallOfFamePanel extends StatelessWidget {
  final ClubPage page;
  final void Function(int sessionId) onOpen;
  const HallOfFamePanel({super.key, required this.page, required this.onOpen});

  @override
  Widget build(BuildContext context) {
    final h = page.raw['hall_of_fame'] is Map ? Map<String, dynamic>.from(page.raw['hall_of_fame']) : null;
    final sub = TextStyle(color: AppColors.text2, fontSize: 13);
    if (h == null || (h['movies_rated'] ?? 0) == 0) {
      return SectionCard(title: 'Hall of Fame', child: Text('Once the club rates a few movies, the best and worst of all time show up here.', style: sub));
    }
    final best = (h['best'] as List? ?? []).map((m) => Map<String, dynamic>.from(m)).toList();
    final worst = h['worst'] is Map ? Map<String, dynamic>.from(h['worst']) : null;
    final picker = h['best_picker'] is Map ? Map<String, dynamic>.from(h['best_picker']) : null;
    return SectionCard(
      title: 'Hall of Fame',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (var i = 0; i < best.length; i++)
          InkWell(
            onTap: () => onOpen(best[i]['session_id'] as int),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(children: [
                SizedBox(width: 28, child: Text('${i + 1}', style: AppColors.current.displayStyle(24).copyWith(color: AppColors.highlight))),
                Poster(path: best[i]['poster_path'] as String?, title: '${best[i]['movie_title']}', width: 36, size: 'w92'),
                const SizedBox(width: AppSpace.sm),
                Expanded(child: Text('${best[i]['movie_title']}', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700))),
                StarRow((best[i]['average'] as num).round()),
                const SizedBox(width: 4),
                Text('${best[i]['average']}', style: sub),
              ]),
            ),
          ),
        if (worst != null) ...[
          const SizedBox(height: AppSpace.sm),
          Text('Lowest rated: ${worst['movie_title']} at ${worst['average']} stars${worst['picked_by'] != null ? ', picked by ${worst['picked_by']}' : ''}', style: sub),
        ],
        if (picker != null) ...[
          const SizedBox(height: AppSpace.sm),
          Text('Best picker of all time: ${picker['username']}, averaging ${picker['average']} over ${picker['picks']} picks',
              style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w600)),
        ],
      ]),
    );
  }
}

/// How often the wheel has landed on each member's suggestion
class PickHistoryPanel extends StatelessWidget {
  final ClubPage page;
  const PickHistoryPanel({super.key, required this.page});

  @override
  Widget build(BuildContext context) {
    final rows = (page.raw['pick_history'] as List? ?? []).map((m) => Map<String, dynamic>.from(m)).toList();
    if (rows.isEmpty) return const SizedBox.shrink();
    final top = rows.map((r) => (r['picked'] as num).toInt()).fold<int>(1, (a, b) => b > a ? b : a);
    return SectionCard(
      title: 'Pick History',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text("How often the wheel has landed on each member's suggestion.", style: TextStyle(color: AppColors.text2, fontSize: 13)),
        const SizedBox(height: AppSpace.sm),
        for (final r in rows)
          Semantics(
            label: '${r['username']}: picked ${r['picked']} of ${r['suggested']} suggestions',
            child: ExcludeSemantics(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(children: [
                  Expanded(flex: 3, child: Text('${r['username']}', overflow: TextOverflow.ellipsis, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700))),
                  Expanded(
                    flex: 4,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(5),
                      child: LinearProgressIndicator(value: (r['picked'] as num) / top, minHeight: 9, backgroundColor: AppColors.surface3, color: AppColors.highlight),
                    ),
                  ),
                  SizedBox(width: 64, child: Text('${r['picked']} of ${r['suggested']}', textAlign: TextAlign.end, style: TextStyle(color: AppColors.text2, fontSize: 13))),
                ]),
              ),
            ),
          ),
      ]),
    );
  }
}

/// Members, leadership and leaving the club
Future<void> showMembersSheet(BuildContext context, ClubPage page, {required VoidCallback onChanged, required VoidCallback onLeft}) {
  final members = (page.raw['members'] as List? ?? []).map((m) => Map<String, dynamic>.from(m)).toList();
  final leaderName = page.leader;
  final api = context.read<ApiService>();
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: AppColors.surface,
    builder: (ctx) {
      Future<void> act(Future<void> Function() run, VoidCallback after) async {
        try {
          await run();
          if (ctx.mounted) Navigator.pop(ctx);
          after();
        } on ApiException catch (e) {
          if (ctx.mounted) showMessage(ctx, e.message);
        }
      }

      return SafeArea(
        child: ListView(shrinkWrap: true, padding: const EdgeInsets.all(AppSpace.lg), children: [
          Text('Members (${members.length})', style: AppColors.current.displayStyle(26)),
          const SizedBox(height: AppSpace.sm),
          for (final m in members)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: AvatarView(avatar: m['avatar'] is Map ? Map<String, dynamic>.from(m['avatar']) : null, name: '${m['username']}'),
              title: Text('${m['username']}'),
              subtitle: '${m['username']}' == leaderName ? const Text('Leader') : null,
              onTap: m['handle'] == null
                  ? null
                  : () => Navigator.of(ctx).push(MaterialPageRoute(builder: (_) => PersonScreen(username: '${m['handle']}'))),
              trailing: page.isLeader && '${m['username']}' != leaderName
                  ? PopupMenuButton<String>(
                      tooltip: tr('Options for ${m['username']}'),
                      onSelected: (v) async {
                        if (v == 'lead') {
                          if (!await confirmDialog(ctx, "Make ${m['username']} the leader of ${page.name}? You'll be a regular member.", 'Make Leader')) return;
                          await act(() async => api.put('/groups/${page.id}/leader', {'userId': m['id']}), onChanged);
                        } else {
                          if (!await confirmDialog(ctx, "Remove ${m['username']} from ${page.name}? Their past ratings and reviews stay. They'd need a new invite to come back.", 'Remove', danger: true)) return;
                          await act(() async => api.delete('/groups/${page.id}/members/${m['id']}'), onChanged);
                        }
                      },
                      itemBuilder: (_) => const [
                        PopupMenuItem(value: 'lead', child: Text('Make Leader')),
                        PopupMenuItem(value: 'remove', child: Text('Remove From Club')),
                      ],
                    )
                  : null,
            ),
          const SizedBox(height: AppSpace.md),
          if (page.isLeader && members.length > 1)
            Text('To leave the club, make someone else the leader first.', style: TextStyle(color: AppColors.text2, fontSize: 13)),
          const SizedBox(height: AppSpace.sm),
          if (!page.isLeader || members.length <= 1)
            OutlinedButton(
              style: OutlinedButton.styleFrom(foregroundColor: AppColors.danger, side: BorderSide(color: AppColors.danger)),
              onPressed: () async {
                final alone = members.length <= 1;
                final ok = await confirmDialog(
                    ctx,
                    alone
                        ? "You're the last member, so leaving ends ${page.name} for good. Leave and delete the club?"
                        : "Leave ${page.name}? Your past ratings and reviews stay in the club's history. You'd need a new invite to come back.",
                    'Leave',
                    danger: true);
                if (ok) await act(() async => api.post('/groups/${page.id}/leave'), onLeft);
              },
              child: const Text('Leave Club'),
            ),
          if (page.isLeader) ...[
            const SizedBox(height: AppSpace.sm),
            TextButton(
              style: TextButton.styleFrom(foregroundColor: AppColors.danger),
              onPressed: () async {
                final ok = await confirmDialog(ctx, "Delete ${page.name} for everyone? Every movie night, review and video in it is deleted. This can't be undone.", 'Delete', danger: true);
                if (ok) await act(() async => api.delete('/groups/${page.id}'), onLeft);
              },
              child: const Text('Delete Club'),
            ),
          ],
        ]),
      );
    },
  );
}
