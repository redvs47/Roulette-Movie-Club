import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import '../widgets/calendar_buttons.dart';
import '../widgets/chat_view.dart';
import '../widgets/common.dart';
import '../widgets/poster_backdrop.dart';
import '../widgets/night_extras.dart';
import '../widgets/leader_controls.dart';
import '../widgets/movie_details_view.dart';
import '../widgets/movie_search_sheet.dart';
import '../widgets/reveal_overlay.dart';
import '../widgets/voting_panel.dart';
import '../widgets/watch_panel.dart';
import 'dashboard_screen.dart' show ModePicker;
import '../util/watch_modes.dart';
import '../widgets/rating_panel.dart';

class SessionScreen extends StatefulWidget {
  final int sessionId;

  const SessionScreen({super.key, required this.sessionId});

  @override
  State<SessionScreen> createState() => _SessionScreenState();
}

class _SessionScreenState extends State<SessionScreen> with SingleTickerProviderStateMixin {
  MovieSession? _session;
  List<Suggestion> _suggestions = [];
  Map<String, dynamic>? _details;
  Map<String, dynamic>? _providers;
  bool _detailsUnavailable = false;
  int? _detailsFor;
  String? _error;
  bool _spinning = false;
  Timer? _poll;
  late final TabController _tabs;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 3, vsync: this);
    _load();
    _poll = Timer.periodic(const Duration(seconds: 15), (_) => _load());
  }

  @override
  void dispose() {
    _poll?.cancel();
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait([_api.getSession(widget.sessionId), _api.getSuggestions(widget.sessionId)]);
      if (!mounted) return;
      final s = results[0] as MovieSession;
      setState(() {
        _session = s;
        _suggestions = results[1] as List<Suggestion>;
        _error = null;
      });
      if (s.tmdbId != null && s.isPicked && _detailsFor != s.tmdbId) _loadDetails(s.tmdbId!);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _loadDetails(int tmdbId) async {
    _detailsFor = tmdbId;
    try {
      final d = await _api.movieDetails(tmdbId);
      final p = await _api.watchProviders(tmdbId).catchError((_) => null);
      if (mounted) {
        setState(() {
          _details = d;
          _providers = p;
          _detailsUnavailable = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _detailsUnavailable = true);
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
      await _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _suggest() async {
    final movie = await MovieSearchSheet.show(context);
    if (movie == null || !mounted) return;
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(movie.releaseYear != null ? '${movie.title} (${movie.releaseYear})' : movie.title),
        content: Text(
            (movie.overview ?? '').length > 240 ? '${movie.overview!.substring(0, 240)}…' : (movie.overview ?? '')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Pick Another')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Suggest This Movie')),
        ],
      ),
    );
    if (yes == true) await _run(() => _api.suggest(widget.sessionId, movie));
  }

  Future<void> _suggestRewatch() async {
    final s = _session;
    if (s == null) return;
    try {
      final page = await _api.getClubPage(s.groupId);
      if (!mounted) return;
      final pick = await showModalBottomSheet<ClubPick>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (ctx) => ListView(padding: const EdgeInsets.all(AppSpace.lg), children: [
          Text("Your Club's Movies", style: AppColors.current.displayStyle(24)),
          const SizedBox(height: AppSpace.sm),
          for (final h in page.history.where((h) => h.tmdbId != null))
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Poster(path: h.posterPath, title: '', width: 40, size: 'w92'),
              title: Text(h.title),
              onTap: () => Navigator.pop(ctx, h),
            ),
        ]),
      );
      if (pick == null) return;
      await _run(() => _api.suggest(widget.sessionId, MovieResult(tmdbId: pick.tmdbId!, title: pick.title, posterPath: pick.posterPath)));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _veto() async {
    final s = _session;
    if (s == null) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Veto This Pick?'),
        content: Text(
            'You get one veto per movie night. ${s.selectedMovieTitle ?? 'This movie'} leaves the wheel, and it spins again for everyone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep It')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Use My Veto')),
        ],
      ),
    );
    if (ok == true) await _spin(veto: true);
  }

  Future<void> _spin({bool respin = false, bool veto = false}) async {
    setState(() => _spinning = true);
    try {
      final result = veto
          ? await _api.veto(widget.sessionId)
          : respin
              ? await _api.respin(widget.sessionId)
              : await _api.spin(widget.sessionId);
      if (!mounted) return;
      await RevealOverlay.show(context, result);
      await _load();
      if (mounted) _tabs.animateTo(1);
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
      await _load();
    } finally {
      if (mounted) setState(() => _spinning = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = _session;
    if (s == null) {
      return Scaffold(
        appBar: AppBar(),
        body: Center(
          child: _error != null
              ? Padding(padding: const EdgeInsets.all(AppSpace.xl), child: ErrorBanner(_error!, onRetry: _load))
              : const CircularProgressIndicator(),
        ),
      );
    }
    final view = SessionView.of(s);

    if (!view.picked) {
      return Scaffold(
        appBar: AppBar(title: Text(s.groupName)),
        body: RefreshIndicator(onRefresh: _load, child: _suggestStage(s, view)),
      );
    }

    // Clubs with the Poster Header design see the movie's poster behind the whole movie night
    final backdrop = s.clubLayout == 'poster' && (s.posterPath ?? '').isNotEmpty;
    final page = Scaffold(
      backgroundColor: backdrop ? Colors.transparent : null,
      appBar: AppBar(
        title: Text(s.selectedMovieTitle ?? s.groupName, overflow: TextOverflow.ellipsis),
        bottom: TabBar(
          controller: _tabs,
          tabs: [
            const Tab(child: Text('Movie Night')),
            const Tab(child: Text('Details')),
            Tab(
                child: Row(mainAxisSize: MainAxisSize.min, children: [
              const Text('Chat'),
              if (!view.chatUnlocked)
                const Padding(padding: EdgeInsets.only(left: 4), child: Icon(Icons.lock_outline, size: 16)),
            ])),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          RefreshIndicator(
            onRefresh: _load,
            child: ListView(
              padding: const EdgeInsets.all(AppSpace.lg),
              children: [
                _Hero(session: s, details: _details),
                const SizedBox(height: AppSpace.md),
                _StatusRow(session: s),
                if (s.status != 'closed') ...[
                  const SizedBox(height: AppSpace.sm),
                  _ModeNote(session: s),
                ],
                const SizedBox(height: AppSpace.lg),
                if (_error != null) ...[ErrorBanner(_error!), const SizedBox(height: AppSpace.lg)],
                if (s.avoidHits.isNotEmpty && s.status != 'closed') ...[
                  Container(
                    padding: const EdgeInsets.all(AppSpace.md),
                    decoration: BoxDecoration(
                      color: AppColors.surface2,
                      borderRadius: BorderRadius.circular(AppRadius.sm),
                      border: Border(left: BorderSide(color: AppColors.warning, width: 3)),
                    ),
                    child: Text(
                        "Heads-up: this pick is ${s.avoidHits.join(' and ')}, which you said you'd rather skip. The club's pick still stands.",
                        style: TextStyle(color: AppColors.text)),
                  ),
                  const SizedBox(height: AppSpace.lg),
                ],
                if (s.vetoNotes.isNotEmpty || s.canVeto) ...[
                  _VetoCard(session: s, busy: _spinning, onVeto: _veto),
                  const SizedBox(height: AppSpace.lg),
                ],
                if (view.stage == 'voting') VotingPanel(session: s, onChanged: _load),
                if (view.stage == 'watching' && !s.isSolo) PlayTogetherCard(session: s),
                if (view.stage == 'watching') WatchPanel(session: s, view: view, onChanged: _load),
                if (view.stage == 'watching' && view.canReview) ...[
                  const SizedBox(height: AppSpace.lg),
                  ElevatedButton.icon(
                    icon: const Icon(Icons.videocam_outlined),
                    label: const Text('Record Your Video Review in the Chat'),
                    onPressed: () => _tabs.animateTo(2),
                  ),
                ],
                if (view.stage == 'closed')
                  EmptyState(
                      icon: Icons.check_circle_outline,
                      title: 'This Movie Night Is Closed',
                      message: tr('Thanks for watching together.')),
                if ((view.stage == 'watching' || view.stage == 'closed') && s.isPicked) ...[
                  const SizedBox(height: AppSpace.lg),
                  RatingPanel(sessionId: s.id, myUserId: context.read<AuthService>().user?.id),
                ],
                if (view.showCalendar) ...[const SizedBox(height: AppSpace.lg), CalendarButtons(sessionId: s.id)],
                const SizedBox(height: AppSpace.lg),
                if (s.isPicked) PredictScoreCard(session: s),
                if (s.isPicked && (s.status == 'closed' || s.me.hasWatched)) ShareNightButton(session: s),
                if (!s.isGuest && s.status != 'closed') GuestPassCard(session: s),
                if (view.isLeader && s.status != 'closed') ...[
                  const SizedBox(height: AppSpace.lg),
                  LeaderControls(session: s, onChanged: _load, onRespin: () => _spin(respin: true))
                ],
              ],
            ),
          ),
          ListView(
            padding: const EdgeInsets.all(AppSpace.lg),
            children: [
              MovieDetailsView(session: s, details: _details, providers: _providers, unavailable: _detailsUnavailable),
            ],
          ),
          ChatView(
              session: s,
              unlocked: view.chatUnlocked,
              canReview: view.canReview,
              needsWatchFirst: view.needsWatchFirst,
              onGoReview: () => _tabs.animateTo(0),
              onReviewed: _load),
        ],
      ),
    );
    if (!backdrop) return page;
    return Stack(children: [
      Positioned.fill(child: PosterBackdrop(path: s.posterPath!)),
      Theme(data: PosterBackdrop.backdropTheme(Theme.of(context)), child: page),
    ]);
  }

  Widget _suggestStage(MovieSession s, SessionView view) {
    final me = context.read<AuthService>().user?.id;
    final mine = _suggestions.where((x) => x.userId == me).toList();
    final t = Theme.of(context).textTheme;
    final columns = MediaQuery.of(context).size.width > 600 ? 4 : 3;

    return ListView(
      padding: const EdgeInsets.all(AppSpace.lg),
      children: [
        _Hero(session: s, details: null),
        const SizedBox(height: AppSpace.md),
        _StatusRow(session: s),
        if (!view.canChooseMode) ...[
          const SizedBox(height: AppSpace.sm),
          _ModeNote(session: s),
        ],
        const SizedBox(height: AppSpace.lg),
        if (view.canChooseMode) ...[
          SectionCard(
            title: 'Watch Mode',
            subtitle: "You're the leader, so you choose how the club watches.",
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              ModePicker(value: s.watchModel, onChanged: (v) => _run(() => _api.setWatchMode(s.id, v))),
              if (s.isSolo) ...[
                const SizedBox(height: AppSpace.md),
                Wrap(
                  spacing: AppSpace.sm,
                  children: deadlineOptions
                      .map((o) => ChoiceChip(
                            label: Text(o.value),
                            selected: s.deadlineDuration == o.key,
                            onSelected: (_) => _run(() => _api.setWatchMode(s.id, 'solo', deadlineDays: o.key)),
                          ))
                      .toList(),
                ),
              ],
            ]),
          ),
          const SizedBox(height: AppSpace.lg),
        ],
        SectionCard(
          title: mine.isEmpty ? (s.isRewatch ? 'Bring Back a Favorite' : 'Suggest a Movie') : 'Your Pick Is In',
          child: s.isGuest
              ? Text("You're a guest for this movie night, so the club's members pick the movies. You can watch, review and join the discussion.",
                  style: TextStyle(color: AppColors.text2))
              : mine.isEmpty
                  ? (s.isRewatch
                      ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text("It's a Rewatch Night, so pick a movie your club has already watched.", style: TextStyle(color: AppColors.text2)),
                          const SizedBox(height: AppSpace.sm),
                          ElevatedButton.icon(onPressed: _suggestRewatch, icon: const Icon(Icons.history), label: const Text("Pick From the Club's Movies")),
                        ])
                      : ElevatedButton.icon(onPressed: _suggest, icon: const Icon(Icons.search), label: const Text('Search for a Movie')))
                  : Text('You suggested ${mine.first.movieTitle}. Waiting on the rest of the club.', style: TextStyle(color: AppColors.text2)),
        ),
        const SizedBox(height: AppSpace.xl),
        Row(children: [
          Expanded(child: Text('In the wheel (${_suggestions.length})', style: t.titleLarge)),
          Text(_suggestions.length >= 2 ? 'Ready to spin' : '${2 - _suggestions.length} more to spin',
              style: TextStyle(color: AppColors.text2)),
        ]),
        const SizedBox(height: AppSpace.md),
        if (_suggestions.isEmpty)
          EmptyState(icon: Icons.local_movies_outlined, title: 'No Suggestions Yet', message: tr('Be the first.'))
        else
          GridView.count(
            crossAxisCount: columns,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: AppSpace.md,
            crossAxisSpacing: AppSpace.md,
            childAspectRatio: 0.52,
            children: _suggestions
                .map((x) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Poster(path: x.posterPath, title: x.movieTitle),
                      const SizedBox(height: AppSpace.xs),
                      Text(x.movieTitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                      Text('from ${x.userId == me ? 'you' : x.username}',
                          maxLines: 1, style: TextStyle(color: AppColors.text3, fontSize: 12)),
                      if (x.meSeen)
                        Tooltip(
                          message: tr("Only you see this. It's from your Letterboxd import."),
                          child: Text('SEEN IT', style: TextStyle(color: AppColors.text2, fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 1)),
                        ),
                    ]))
                .toList(),
          ),
        const SizedBox(height: AppSpace.xl),
        ElevatedButton(
          onPressed: canSpin(s, _suggestions) && !_spinning ? () => _spin() : null,
          style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(56)),
          child: Text(_spinning ? 'Spinning…' : 'Spin the Wheel'),
        ),
        if (_suggestions.length < 2)
          Padding(
            padding: const EdgeInsets.only(top: AppSpace.sm),
            child: Text('The wheel needs at least 2 suggestions.',
                textAlign: TextAlign.center, style: TextStyle(color: AppColors.text3)),
          ),
      ],
    );
  }
}

class _Hero extends StatelessWidget {
  final MovieSession session;
  final Map<String, dynamic>? details;

  const _Hero({required this.session, required this.details});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final backdrop = details?['backdrop_url'] as String?;
    final runtime = details?['runtime'];
    final genres = (details?['genres'] as List?)?.take(3).map((g) => g['name']).join(', ');
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: Stack(children: [
        Positioned.fill(
          child: Container(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [AppColors.accentGlow, AppColors.surface]),
            ),
          ),
        ),
        if (backdrop != null)
          Positioned.fill(
            child: Opacity(
                opacity: 0.4,
                child: Image.network(backdrop, fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: (_, __, ___) => const SizedBox())),
          ),
        if (backdrop != null)
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [AppColors.bg.withValues(alpha: 0.1), AppColors.bg],
                    stops: const [0, 0.95]),
              ),
            ),
          ),
        Padding(
          padding: const EdgeInsets.all(AppSpace.lg),
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            if (session.isPicked) ...[
              Poster(path: session.posterPath, title: session.selectedMovieTitle ?? '', width: 110, size: 'w342'),
              const SizedBox(width: AppSpace.lg),
            ],
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(height: session.isPicked ? 0 : AppSpace.xxl),
                Text(session.groupName.toUpperCase(),
                    style: TextStyle(
                        color: AppColors.text2, fontSize: 12, fontWeight: FontWeight.w800, letterSpacing: 1.4)),
                const SizedBox(height: AppSpace.xs),
                Text(session.isPicked ? (session.selectedMovieTitle ?? '') : 'What are we watching?',
                    style: t.headlineMedium),
                const SizedBox(height: AppSpace.xs),
                Text(
                  session.isPicked
                      ? [
                          session.releaseYear,
                          if (runtime is int && runtime > 0) '$runtime min',
                          if (genres != null && genres.isNotEmpty) genres
                        ].whereType<String>().join(' · ')
                      : 'Everyone suggests one movie. Then the wheel picks one.',
                  style: TextStyle(color: AppColors.text2),
                ),
              ]),
            ),
          ]),
        ),
      ]),
    );
  }
}

class _StatusRow extends StatelessWidget {
  final MovieSession session;

  const _StatusRow({required this.session});

  @override
  Widget build(BuildContext context) {
    return Wrap(
        spacing: AppSpace.sm,
        runSpacing: AppSpace.xs,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          StatusPill.accent(statusLabels[session.status] ?? session.status),
          StatusPill(session.isSolo ? 'Solo Mode' : 'Party Mode'),
          if (session.deadlineDate != null && session.status != 'closed')
            StatusPill.warning(timeLeft(session.deadlineDate)),
          if (session.isRewatch) const StatusPill('Rewatch Night'),
          if (session.isGuest) const StatusPill("You're a Guest"),
          if (session.themeLabel != null && (session.status == 'collecting_suggestions' || session.raw['theme_label'] != null))
            StatusPill('Theme: ${session.themeLabel}'),
          Text('${session.memberCount} members', style: TextStyle(color: AppColors.text3, fontSize: 13)),
        ]);
  }
}

/// The mode's name and what it means, for anyone who isn't choosing it
class _ModeNote extends StatelessWidget {
  final MovieSession session;
  const _ModeNote({required this.session});

  @override
  Widget build(BuildContext context) {
    final m = watchModeInfo(session.watchModel);
    return Text.rich(
      TextSpan(children: [
        TextSpan(text: '${m.name}: ', style: const TextStyle(fontWeight: FontWeight.w700)),
        TextSpan(text: m.description),
      ]),
      style: TextStyle(color: AppColors.text2),
    );
  }
}

/// One veto per member per movie night, and who has used theirs
class _VetoCard extends StatelessWidget {
  final MovieSession session;
  final bool busy;
  final VoidCallback onVeto;
  const _VetoCard({required this.session, required this.busy, required this.onVeto});

  @override
  Widget build(BuildContext context) {
    final s = session;
    return SectionCard(
      title: 'Vetoes',
      subtitle: s.me.usedVeto
          ? "You've used your veto for this movie night."
          : 'Everyone gets one veto per movie night. Using it spins the wheel again without this movie.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final note in s.vetoNotes)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpace.xs),
            child: Row(children: [
              Icon(Icons.block, size: 16, color: AppColors.text2),
              const SizedBox(width: AppSpace.sm),
              Expanded(child: Text(note, style: TextStyle(color: AppColors.text2))),
            ]),
          ),
        if (s.canVeto) ...[
          if (s.vetoNotes.isNotEmpty) const SizedBox(height: AppSpace.sm),
          OutlinedButton.icon(
            onPressed: busy ? null : onVeto,
            icon: const Icon(Icons.block, size: 18),
            label: const Text('Veto This Pick'),
          ),
        ],
      ]),
    );
  }
}
