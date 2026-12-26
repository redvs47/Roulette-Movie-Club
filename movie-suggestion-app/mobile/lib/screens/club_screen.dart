import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import '../util/watch_modes.dart';
import '../widgets/club_art.dart';
import '../widgets/common.dart';
import '../widgets/club_extras.dart';
import '../widgets/invite_sheet.dart';
import '../widgets/stars.dart';

/// What the club page hands back to the Clubs list
enum ClubPageResult { startNight }

/// A club's own page, in the design its leader picked: Poster Header or Ticket Stubs
class ClubScreen extends StatefulWidget {
  final Group group;
  const ClubScreen({super.key, required this.group});

  @override
  State<ClubScreen> createState() => _ClubScreenState();
}

class _ClubScreenState extends State<ClubScreen> {
  ClubPage? _page;
  String? _error;
  late Group _group = widget.group;
  Timer? _tick;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _load();
    // Keeps the countdown current
    _tick = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final p = await _api.getClubPage(widget.group.id);
      if (mounted) {
        setState(() {
          _page = p;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _openNight(int id) async {
    await Navigator.pushNamed(context, '/session/$id');
    _load();
  }

  Future<void> _invite() async {
    final changed = await showInviteSheet(context, _group);
    if (changed != null) _group = changed;
  }

  Future<void> _chooseDesign() async {
    final p = _page;
    if (p == null) return;
    final pick = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: AppColors.surface,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpace.lg),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Club Page Design', style: AppColors.current.displayStyle(26)),
            const SizedBox(height: AppSpace.xs),
            Text('Everyone in the club sees the design you pick.', style: TextStyle(color: AppColors.text2)),
            const SizedBox(height: AppSpace.lg),
            LayoutPicker(value: p.layout, onChanged: (v) => Navigator.pop(ctx, v)),
          ]),
        ),
      ),
    );
    if (pick == null || pick == p.layout) return;
    try {
      await _api.setClubLayout(p.id, pick);
      await _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = _page;
    return Scaffold(
      extendBodyBehindAppBar: p != null && !p.isStubs,
      appBar: AppBar(
        backgroundColor: p != null && !p.isStubs ? Colors.transparent : AppColors.bg,
        elevation: 0,
        title: p != null && p.isStubs ? const Text('Club') : null,
        actions: [
          PopupMenuButton<String>(
            tooltip: tr('Club Options'),
            icon: const Icon(Icons.more_horiz),
            onSelected: (v) {
              if (v == 'invite') _invite();
              if (v == 'design') _chooseDesign();
              if (v == 'members' && _page != null) {
                showMembersSheet(context, _page!, onChanged: _load, onLeft: () => Navigator.of(context).pop());
              }
            },
            itemBuilder: (_) => [
              if (p?.isLeader ?? widget.group.isLeader) const PopupMenuItem(value: 'invite', child: Text('Invite Friends')),
              if (p?.isLeader ?? widget.group.isLeader)
                const PopupMenuItem(value: 'design', child: Text('Club Page Design')),
              const PopupMenuItem(value: 'members', child: Text('Members and Leaving')),
            ],
          ),
        ],
      ),
      body: p == null
          ? (_error != null
              ? Padding(padding: const EdgeInsets.all(AppSpace.lg), child: ErrorBanner(_error!, onRetry: _load))
              : const Center(child: CircularProgressIndicator()))
          : RefreshIndicator(
              onRefresh: _load,
              child: p.isStubs ? _stubs(p) : _poster(p),
            ),
    );
  }

  // ---------- shared pieces ----------

  String _membersLine(ClubPage p) =>
      '${p.members.length} member${p.members.length == 1 ? '' : 's'} · ${watchModeInfo(p.active?.watchModel ?? p.defaultWatchModel).name}';

  /// The one main action for the club right now
  ({String label, VoidCallback? onTap}) _action(ClubPage p) {
    final a = p.active;
    if (a == null) {
      if (!p.isLeader) return (label: tr('Waiting for the Leader to Start'), onTap: null);
      if (p.members.length < 2) return (label: tr('Needs 2 Members to Start'), onTap: null);
      return (label: tr('Start a Movie Night'), onTap: () => Navigator.pop(context, ClubPageResult.startNight));
    }
    void open() => _openNight(a.id);
    return switch (a.status) {
      'collecting_suggestions' => (
          label: p.activeSuggestions > 0 ? 'Suggest a Movie' : 'Be the First to Suggest',
          onTap: open
        ),
      'voting' => (label: tr('Vote on a Time'), onTap: open),
      _ => (label: tr('Open Movie Night'), onTap: open),
    };
  }

  String _nightLine(ClubPage p) {
    final a = p.active!;
    final mode = watchModeInfo(a.watchModel).name;
    return switch (a.status) {
      'collecting_suggestions' =>
        '$mode · ${p.activeSuggestions} of ${p.members.length} suggested, then the wheel picks',
      'voting' => '$mode · ${p.activeVoters} of ${p.members.length} voted on a time',
      _ => '$mode · ${p.activeWatched} of ${p.members.length} watched',
    };
  }

  DateTime? _target(MovieSession a) => a.scheduledWatchTime ?? (a.status == 'watching' ? a.deadlineDate : null);

  Widget _countdown(MovieSession a) {
    final t = _target(a);
    if (t == null) return const SizedBox.shrink();
    var left = t.difference(DateTime.now());
    if (left.isNegative) left = Duration.zero;
    String two(int n) => n.toString().padLeft(2, '0');
    Widget unit(String n, String label) => Expanded(
          child: Column(children: [
            Text(n, style: AppColors.current.displayStyle(38).copyWith(color: AppColors.highlight)),
            Text(label,
                style: TextStyle(color: AppColors.text2, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1)),
          ]),
        );
    return Semantics(
      label: a.scheduledWatchTime != null
          ? 'Movie night starts in ${timeLeft(t)}'
          : 'Watch it by the deadline, ${timeLeft(t)}',
      excludeSemantics: true,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: AppSpace.md),
        padding: const EdgeInsets.symmetric(vertical: AppSpace.md),
        decoration: BoxDecoration(
          border: Border.symmetric(horizontal: BorderSide(color: AppColors.border)),
        ),
        child: Row(children: [
          unit(two(left.inDays), 'DAYS'),
          unit(two(left.inHours % 24), 'HRS'),
          unit(two(left.inMinutes % 60), 'MIN'),
        ]),
      ),
    );
  }

  Widget _slots(ClubPage p) {
    if (p.slots.isEmpty) {
      return Text('No times added yet. Anyone can add a few.', style: TextStyle(color: AppColors.text2));
    }
    final top = p.slots.fold<int>(1, (m, s) => s.voteCount > m ? s.voteCount : m);
    final sorted = [...p.slots]..sort((a, b) => b.voteCount.compareTo(a.voteCount));
    return Column(children: [
      for (final s in sorted.take(3))
        Padding(
          padding: const EdgeInsets.only(top: AppSpace.sm),
          child: Row(children: [
            SizedBox(
                width: 132,
                child: Text(formatSlot(s.time),
                    style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w600, fontSize: 14))),
            Expanded(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: s.voteCount / top,
                  minHeight: 8,
                  backgroundColor: AppColors.surface3,
                  valueColor: AlwaysStoppedAnimation(AppColors.highlight),
                ),
              ),
            ),
            SizedBox(
                width: 64,
                child: Text('${s.voteCount} vote${s.voteCount == 1 ? '' : 's'}',
                    textAlign: TextAlign.right, style: TextStyle(color: AppColors.text2, fontSize: 13))),
          ]),
        ),
    ]);
  }

  Widget _faces(List<String> names, {double size = 30}) {
    const colors = [
      Color(0xFFC98B3A),
      Color(0xFF4A7FA8),
      Color(0xFF9A5A7A),
      Color(0xFF5A8A6A),
      Color(0xFF8A6A4A),
      Color(0xFF6A6A9A)
    ];
    final shown = names.take(6).toList();
    return SizedBox(
      width: size + (shown.length - 1) * (size - 9),
      height: size,
      child: Stack(children: [
        for (var i = 0; i < shown.length; i++)
          Positioned(
            left: i * (size - 9),
            child: Container(
              width: size,
              height: size,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: colors[i % colors.length],
                  border: Border.all(color: AppColors.bg, width: 2)),
              child: Text(shown[i].isEmpty ? '?' : shown[i][0].toUpperCase(),
                  style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: size * 0.42)),
            ),
          ),
      ]),
    );
  }

  Widget _sectionLabel(String text, {String? trailing}) => Padding(
        padding: const EdgeInsets.only(bottom: AppSpace.md),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(child: Text(AppColors.current.headline(text), style: AppColors.current.displayStyle(22))),
          if (trailing != null)
            Text(trailing, style: TextStyle(color: AppColors.accentText, fontWeight: FontWeight.w700, fontSize: 13)),
        ]),
      );

  Widget _mainButton(ClubPage p) {
    final a = _action(p);
    return SizedBox(
      width: double.infinity,
      child: ElevatedButton(
        onPressed: a.onTap,
        style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
        child: Text(a.label),
      ),
    );
  }

  Widget _emptyNight(ClubPage p) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(AppColors.current.headline('No Movie Night Yet'), style: AppColors.current.displayStyle(24)),
        const SizedBox(height: AppSpace.xs),
        Text(
            p.isLeader
                ? 'Start one and everyone can suggest a movie for the wheel.'
                : 'The leader starts the next one.',
            style: TextStyle(color: AppColors.text2)),
        const SizedBox(height: AppSpace.lg),
        _mainButton(p),
      ]);

  // ---------- Poster Header ----------

  Widget _poster(ClubPage p) {
    final top = MediaQuery.of(context).padding.top;
    final posters = p.history.where((h) => h.posterPath != null).toList();
    if (p.active?.posterPath != null) {
      posters.insert(
          0,
          ClubPick(
              sessionId: p.active!.id, title: p.active!.selectedMovieTitle ?? '', posterPath: p.active!.posterPath));
    }
    final a = p.active;
    final stat = p.year;
    return ListView(
      padding: EdgeInsets.zero,
      children: [
        SizedBox(
          height: 300 + top * 0.5,
          child: Stack(fit: StackFit.expand, children: [
            if (posters.isEmpty) ClubArt(p.name, size: 600, radius: 0) else _Collage(posters: posters),
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [AppColors.bg.withValues(alpha: 0.35), AppColors.bg.withValues(alpha: 0.85), AppColors.bg],
                  stops: const [0, 0.62, 1],
                ),
              ),
            ),
            Positioned(
              left: AppSpace.lg,
              right: AppSpace.lg,
              bottom: AppSpace.sm,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(AppColors.current.headline(p.name),
                    style: AppColors.current.displayStyle(44).copyWith(height: 0.95)),
                const SizedBox(height: AppSpace.sm),
                Row(children: [
                  _faces(p.members),
                  const SizedBox(width: AppSpace.sm),
                  Expanded(child: Text(_membersLine(p), style: TextStyle(color: AppColors.text2))),
                ]),
              ]),
            ),
          ]),
        ),
        if (AppColors.current.isMarquee)
          const Padding(
              padding: EdgeInsets.symmetric(vertical: AppSpace.sm), child: Center(child: MarqueeLights(width: 340))),
        Padding(
          padding: const EdgeInsets.all(AppSpace.lg),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.md)],
            _Panel(
              child: a == null
                  ? _emptyNight(p)
                  : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(AppColors.current.headline('Next Movie Night'),
                                style: TextStyle(
                                    color: AppColors.highlight,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: 1)),
                            const SizedBox(height: 4),
                            Text(AppColors.current.headline(a.selectedMovieTitle ?? 'The Wheel Is Open'),
                                style: AppColors.current.displayStyle(28)),
                            const SizedBox(height: 4),
                            Text(
                                a.isPicked
                                    ? 'Picked by the wheel${p.activePickedBy == null ? '' : ' · ${p.activePickedBy}\'s suggestion'}'
                                    : _nightLine(p),
                                style: TextStyle(color: AppColors.text2, fontSize: 13)),
                          ]),
                        ),
                        if (a.posterPath != null) ...[
                          const SizedBox(width: AppSpace.md),
                          Poster(path: a.posterPath, title: a.selectedMovieTitle ?? '', width: 58, size: 'w185'),
                        ],
                      ]),
                      _countdown(a),
                      if (a.isPicked) Text(_nightLine(p), style: TextStyle(color: AppColors.text2, fontSize: 13)),
                      if (a.status == 'voting') _slots(p),
                      const SizedBox(height: AppSpace.lg),
                      _mainButton(p),
                      if (a.isPicked) ...[
                        const SizedBox(height: AppSpace.sm),
                        Center(
                          child: Text('Reminders go out the day before and an hour before',
                              style: TextStyle(color: AppColors.text2, fontSize: 12)),
                        ),
                      ],
                    ]),
            ),
            const SizedBox(height: AppSpace.xl),
            ThemePanel(page: p, onChanged: _load),
            const SizedBox(height: AppSpace.lg),
            _sectionLabel('Past Picks', trailing: p.history.isEmpty ? null : '${p.history.length} ${p.history.length == 1 ? 'Movie' : 'Movies'}'),
            if (p.history.isEmpty)
              Text('Movies the club watches show up here, with everyone\'s stars.',
                  style: TextStyle(color: AppColors.text2))
            else
              SizedBox(
                // Poster plus two lines of text, taller when the phone's text is bigger
                height: 156 + MediaQuery.textScalerOf(context).scale(56),
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: p.history.length,
                  separatorBuilder: (_, __) => const SizedBox(width: AppSpace.md),
                  itemBuilder: (_, i) {
                    final h = p.history[i];
                    return InkWell(
                      onTap: () => _openNight(h.sessionId),
                      child: SizedBox(
                        width: 104,
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Poster(path: h.posterPath, title: h.title, width: 104, size: 'w185'),
                          const SizedBox(height: 6),
                          Text(h.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700, fontSize: 13)),
                          h.average == null
                              ? Text('No ratings', style: TextStyle(color: AppColors.text3, fontSize: 12))
                              : Row(children: [
                                  StarRow(h.average!, size: 12),
                                  const SizedBox(width: 4),
                                  Text('${h.average}', style: TextStyle(color: AppColors.text2, fontSize: 12)),
                                ]),
                        ]),
                      ),
                    );
                  },
                ),
              ),
            const SizedBox(height: AppSpace.xl),
            HallOfFamePanel(page: p, onOpen: _openNight),
            const SizedBox(height: AppSpace.lg),
            PickHistoryPanel(page: p),
            const SizedBox(height: AppSpace.lg),
            _sectionLabel('This Year'),
            // Same height for all three, however big the text gets
            IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _StatTile('${stat.movies}', 'Movies watched'),
              const SizedBox(width: AppSpace.sm),
              _StatTile(stat.average?.toString() ?? '–', 'Average rating'),
              const SizedBox(width: AppSpace.sm),
              _StatTile(stat.bestPicker ?? '–',
                  stat.bestPicker == null ? 'Best picks' : 'Best picks · ${stat.bestPickerAverage}'),
            ])),
            const SizedBox(height: AppSpace.md),
            Text('Your full Year in Review is on your Profile.',
                style: TextStyle(color: AppColors.text2, fontSize: 13)),
            const SizedBox(height: AppSpace.xxl),
          ]),
        ),
      ],
    );
  }

  // ---------- Ticket Stubs ----------

  Widget _stubs(ClubPage p) {
    final a = p.active;
    final stat = p.year;
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.sm, AppSpace.lg, AppSpace.xxl),
      children: [
        Row(children: [
          ClubArt(p.name, size: 72, radius: AppColors.current.cardRadius),
          const SizedBox(width: AppSpace.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(AppColors.current.headline(p.name),
                  style: AppColors.current.displayStyle(32).copyWith(height: 0.95)),
              const SizedBox(height: AppSpace.sm),
              Row(children: [
                _faces(p.members, size: 24),
                const SizedBox(width: AppSpace.sm),
                Expanded(child: Text(_membersLine(p), style: TextStyle(color: AppColors.text2, fontSize: 13))),
              ]),
            ]),
          ),
        ]),
        const SizedBox(height: AppSpace.lg),
        if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.md)],
        a == null ? _Panel(child: _emptyNight(p)) : _nowShowing(p, a),
        const SizedBox(height: AppSpace.xl),
        ThemePanel(page: p, onChanged: _load),
        const SizedBox(height: AppSpace.lg),
        _sectionLabel('Box Office'),
        _LetterBoard(lines: [
          '${stat.movies} WATCHED',
          if (stat.average != null) 'AVERAGE ${stat.average}',
          if (stat.bestPicker != null) '${stat.bestPicker!.toUpperCase()} ${stat.bestPickerAverage}',
        ]),
        const SizedBox(height: AppSpace.xl),
        HallOfFamePanel(page: p, onOpen: _openNight),
        const SizedBox(height: AppSpace.lg),
        PickHistoryPanel(page: p),
        const SizedBox(height: AppSpace.lg),
        _sectionLabel('Ticket Stubs', trailing: p.history.isEmpty ? null : '${p.history.length} ${p.history.length == 1 ? 'Movie' : 'Movies'}'),
        if (p.history.isEmpty)
          Text('Every movie the club watches gets a stub here, with its stars and a review.',
              style: TextStyle(color: AppColors.text2))
        else
          for (final h in p.history) _Stub(pick: h, onTap: () => _openNight(h.sessionId)),
      ],
    );
  }

  Widget _nowShowing(ClubPage p, MovieSession a) {
    final on = AppColors.onAccent;
    final when = _target(a);
    final eyebrow = [
      a.isPicked ? 'NOW SHOWING' : 'UP NEXT',
      if (a.scheduledWatchTime != null) formatSlot(a.scheduledWatchTime!).toUpperCase(),
      if (a.scheduledWatchTime == null && when != null) 'WATCH BY ${shortDate(when).toUpperCase()}',
    ].join(' · ');
    final action = _action(p);
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
      child: Container(
        color: AppColors.accent,
        child: IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(AppSpace.lg),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(eyebrow,
                      style: TextStyle(
                          color: on.withValues(alpha: 0.85),
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.2)),
                  const SizedBox(height: 4),
                  Text(AppColors.current.headline(a.selectedMovieTitle ?? 'The Wheel Is Open'),
                      style: AppColors.current.displayStyle(28).copyWith(color: on)),
                  const SizedBox(height: 6),
                  Text(
                      [
                        _nightLine(p),
                        if (when != null) 'in ${timeLeft(when).replaceAll(' left', '')}',
                      ].join(' · '),
                      style: TextStyle(color: on.withValues(alpha: 0.9), fontSize: 13)),
                  const SizedBox(height: AppSpace.md),
                  TextButton(
                    onPressed: action.onTap,
                    style: TextButton.styleFrom(
                      backgroundColor: on,
                      foregroundColor: AppColors.accent,
                      disabledBackgroundColor: on.withValues(alpha: 0.5),
                      padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg, vertical: AppSpace.sm),
                      shape:
                          RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppColors.current.buttonRadius)),
                    ),
                    child: Text(action.label, style: const TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ]),
              ),
            ),
            if (a.posterPath != null)
              Container(
                width: 96,
                alignment: Alignment.center,
                decoration:
                    BoxDecoration(border: Border(left: BorderSide(color: on.withValues(alpha: 0.45), width: 2))),
                child: Poster(path: a.posterPath, title: a.selectedMovieTitle ?? '', width: 66, size: 'w185'),
              ),
          ]),
        ),
      ),
    );
  }
}

/// Two rows of past posters, side by side, behind the Poster Header
class _Collage extends StatelessWidget {
  final List<ClubPick> posters;
  const _Collage({required this.posters});

  @override
  Widget build(BuildContext context) {
    final list = [for (var i = 0; i < 8; i++) posters[i % posters.length]];
    Widget row(List<ClubPick> items) => Expanded(
          child: Row(children: [
            for (final p in items)
              Expanded(child: ExcludeSemantics(child: _CoverImage(path: p.posterPath, title: p.title))),
          ]),
        );
    return Column(children: [row(list.sublist(0, 4)), row(list.sublist(4, 8))]);
  }
}

class _CoverImage extends StatelessWidget {
  final String? path;
  final String title;
  const _CoverImage({required this.path, required this.title});

  @override
  Widget build(BuildContext context) {
    final url = posterUrl(path, size: 'w185');
    final fallback = Container(color: AppColors.surface2);
    if (url.isEmpty) return fallback;
    return SizedBox.expand(child: Image.network(url, fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: (_, __, ___) => fallback));
  }
}

class _Panel extends StatelessWidget {
  final Widget child;
  const _Panel({required this.child});

  @override
  Widget build(BuildContext context) {
    if (!AppColors.current.isMarquee) {
      return Container(
        padding: const EdgeInsets.symmetric(vertical: AppSpace.lg),
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: AppColors.text), bottom: BorderSide(color: AppColors.border)),
        ),
        child: child,
      );
    }
    return Container(
      padding: const EdgeInsets.all(AppSpace.lg),
      decoration: BoxDecoration(
        color: AppColors.surface,
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
      ),
      child: child,
    );
  }
}

class _StatTile extends StatelessWidget {
  final String value;
  final String label;
  const _StatTile(this.value, this.label);

  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          constraints: const BoxConstraints(minHeight: 96),
          padding: const EdgeInsets.all(AppSpace.md),
          decoration: AppColors.current.isMarquee
              ? BoxDecoration(
                  color: AppColors.surface,
                  border: Border.all(color: AppColors.border),
                  borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
                )
              : BoxDecoration(border: Border(top: BorderSide(color: AppColors.text))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(AppColors.current.headline(value), style: AppColors.current.displayStyle(26))),
            const SizedBox(height: AppSpace.sm),
            Text(label, maxLines: 2, style: TextStyle(color: AppColors.text2, fontSize: 12)),
          ]),
        ),
      );
}

/// Cinema letter board: white tiles on black, in every theme, like a real sign
class _LetterBoard extends StatelessWidget {
  final List<String> lines;
  const _LetterBoard({required this.lines});

  @override
  Widget build(BuildContext context) {
    Widget line(String text) {
      final t = text.length > 14 ? text.substring(0, 14) : text;
      return Wrap(alignment: WrapAlignment.center, spacing: 3, runSpacing: 3, children: [
        for (final c in t.split(''))
          c == ' '
              ? const SizedBox(width: 10, height: 30)
              : Container(
                  width: 20,
                  height: 30,
                  alignment: Alignment.center,
                  color: const Color(0xFFF4F1EA),
                  child: Text(c,
                      style: const TextStyle(
                          fontFamily: 'BigShouldersDisplay',
                          fontWeight: FontWeight.w900,
                          fontSize: 22,
                          color: Color(0xFF15130F))),
                ),
      ]);
    }

    return Semantics(
      label: lines.join(', '),
      excludeSemantics: true,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: AppSpace.lg, horizontal: AppSpace.sm),
        decoration: BoxDecoration(
          color: const Color(0xFF101010),
          borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
        ),
        child: Column(children: [
          for (var i = 0; i < lines.length; i++) ...[if (i > 0) const SizedBox(height: 6), line(lines[i])],
        ]),
      ),
    );
  }
}

/// One past movie night as a ticket stub: date, poster, stars, picker and a review
class _Stub extends StatelessWidget {
  final ClubPick pick;
  final VoidCallback onTap;
  const _Stub({required this.pick, required this.onTap});

  static const _months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  @override
  Widget build(BuildContext context) {
    final d = pick.watchedOn;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpace.sm),
      child: Material(
        color: AppColors.surface,
        shape: RoundedRectangleBorder(
          side: BorderSide(color: AppColors.border),
          borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Container(
                width: 64,
                decoration: BoxDecoration(border: Border(right: BorderSide(color: AppColors.border, width: 2))),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Text(d == null ? '' : _months[d.month - 1],
                      style: TextStyle(
                          color: AppColors.text2, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1)),
                  Text(d == null ? '–' : d.day.toString().padLeft(2, '0'), style: AppColors.current.displayStyle(30)),
                ]),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(AppSpace.md),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Poster(path: pick.posterPath, title: pick.title, width: 46, size: 'w92'),
                    const SizedBox(width: AppSpace.md),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(pick.title,
                            style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700, fontSize: 15)),
                        const SizedBox(height: 2),
                        Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, children: [
                          if (pick.average != null) StarRow(pick.average!, size: 12),
                          Text(
                              [
                                if (pick.average != null) '${pick.average}',
                                if (pick.pickedBy != null) 'picked by ${pick.pickedBy}',
                              ].join(' · '),
                              style: TextStyle(color: AppColors.text2, fontSize: 12)),
                        ]),
                        if (pick.reviewText != null) ...[
                          const SizedBox(height: 6),
                          Text('“${pick.reviewText}” — ${pick.reviewBy}',
                              maxLines: 3,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: AppColors.text, fontStyle: FontStyle.italic, fontSize: 13)),
                        ],
                      ]),
                    ),
                  ]),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// The two club page designs, each with a small drawing of its layout
class LayoutPicker extends StatelessWidget {
  final String value;
  final ValueChanged<String> onChanged;
  const LayoutPicker({super.key, required this.value, required this.onChanged});

  static const options = [
    ('poster', 'Poster Header', 'Past posters across the top, a countdown, and the club\'s stats.'),
    ('stubs', 'Ticket Stubs', 'A Now Showing ticket, a letter board, and a stub for every movie.'),
  ];

  @override
  Widget build(BuildContext context) {
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      for (final (id, name, note) in options) ...[
        if (id != 'poster') const SizedBox(width: AppSpace.md),
        Expanded(
          child: Semantics(
            selected: value == id,
            button: true,
            label: tr('$name. $note'),
            excludeSemantics: true,
            child: InkWell(
              onTap: () => onChanged(id),
              borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
              child: Container(
                padding: const EdgeInsets.all(AppSpace.md),
                decoration: BoxDecoration(
                  color: AppColors.surface2,
                  borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
                  border: Border.all(
                      color: value == id ? AppColors.accentText : AppColors.border, width: value == id ? 2 : 1),
                ),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Center(child: LayoutPreview(kind: id)),
                  const SizedBox(height: AppSpace.sm),
                  Row(children: [
                    Expanded(child: Text(name, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800))),
                    if (value == id) Icon(Icons.check_circle, size: 18, color: AppColors.accentText),
                  ]),
                  const SizedBox(height: 2),
                  Text(note, style: TextStyle(color: AppColors.text2, fontSize: 12, height: 1.3)),
                ]),
              ),
            ),
          ),
        ),
      ],
    ]);
  }
}

/// A tiny drawing of a club page layout, so the choice is easy to picture
class LayoutPreview extends StatelessWidget {
  final String kind;
  const LayoutPreview({super.key, required this.kind});

  @override
  Widget build(BuildContext context) {
    final line = AppColors.text3.withValues(alpha: 0.5);
    final hi = AppColors.highlight;
    Widget bar(double w, {Color? c, double h = 5}) => Container(
        width: w, height: h, decoration: BoxDecoration(color: c ?? line, borderRadius: BorderRadius.circular(2)));
    final posterColors = [
      const Color(0xFF8A4A5A),
      const Color(0xFF3A3A6A),
      const Color(0xFF2E5A44),
      const Color(0xFF7A3030)
    ];
    return Container(
      width: 72,
      height: 120,
      decoration: BoxDecoration(
        color: AppColors.bg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: kind == 'stubs'
          ? Padding(
              padding: const EdgeInsets.all(6),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(
                    height: 22,
                    decoration: BoxDecoration(color: AppColors.accent, borderRadius: BorderRadius.circular(3))),
                const SizedBox(height: 5),
                Container(
                    height: 16,
                    color: const Color(0xFF101010),
                    alignment: Alignment.center,
                    child: bar(36, c: const Color(0xFFF4F1EA), h: 4)),
                const SizedBox(height: 5),
                for (var i = 0; i < 3; i++) ...[
                  Container(
                    height: 16,
                    decoration: BoxDecoration(border: Border.all(color: line), borderRadius: BorderRadius.circular(2)),
                    child: Row(children: [
                      Container(width: 12, decoration: BoxDecoration(border: Border(right: BorderSide(color: line)))),
                      const SizedBox(width: 4),
                      bar(26),
                    ]),
                  ),
                  const SizedBox(height: 4),
                ],
              ]),
            )
          : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(
                height: 40,
                child: Row(children: [for (final c in posterColors) Expanded(child: Container(color: c))]),
              ),
              Padding(
                padding: const EdgeInsets.all(6),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  bar(44, c: AppColors.text, h: 6),
                  const SizedBox(height: 6),
                  Row(
                      mainAxisAlignment: MainAxisAlignment.spaceAround,
                      children: [bar(10, c: hi, h: 8), bar(10, c: hi, h: 8), bar(10, c: hi, h: 8)]),
                  const SizedBox(height: 6),
                  Container(
                      height: 8,
                      decoration: BoxDecoration(color: AppColors.accent, borderRadius: BorderRadius.circular(2))),
                  const SizedBox(height: 6),
                  Row(children: [
                    for (var i = 0; i < 3; i++) ...[
                      Container(width: 14, height: 20, color: posterColors[i]),
                      const SizedBox(width: 3)
                    ]
                  ]),
                ]),
              ),
            ]),
    );
  }
}
