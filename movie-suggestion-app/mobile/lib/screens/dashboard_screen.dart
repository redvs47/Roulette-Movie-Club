import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../services/pending_invite.dart';
import '../widgets/invite_sheet.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import '../widgets/club_art.dart';
import 'auth_screen.dart' show BrandMark;
import '../widgets/common.dart';
import '../util/watch_modes.dart';
import 'profile_screen.dart';
import 'club_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  List<Group>? _groups;
  Map<int, List<PendingRequest>> _pending = {};
  Map<int, bool> _muted = {};
  String? _error;
  int _unread = 0;
  Timer? _poll;
  PendingInvite? _invite;
  HomeData _home = const HomeData();
  int _tab = 0;
  final _profileKey = GlobalKey<ProfileScreenState>();

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _load();
    _loadUnread();
    _poll = Timer.periodic(const Duration(seconds: 20), (_) => _loadUnread());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _invite = context.read<PendingInvite>();
      _invite!.addListener(_joinFromLink);
      _joinFromLink();
      // A brand-new account gets the quick questions, then the tour
      final auth = context.read<AuthService>();
      if (auth.newAccount) {
        auth.newAccount = false;
        Navigator.pushNamed(context, '/welcome');
      } else {
        // Keep the stored account (name, picture, tastes) current
        context.read<ApiService>().me().then((u) => auth.updateUser(u)).catchError((_) {});
      }
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    _invite?.removeListener(_joinFromLink);
    super.dispose();
  }

  Future<void> _joinFromLink() async {
    final code = _invite?.take();
    if (code != null) await _join(code);
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait([
        _api.getGroups(),
        _api.getHome().catchError((_) => const HomeData()),
      ]);
      final groups = results[0] as List<Group>;
      final home = results[1] as HomeData;
      // Requests load only after groups arrive, for groups this user leads
      final pendingEntries = await Future.wait(groupsWithPendingRequests(groups).map(
        (g) async => MapEntry(g.id, await _api.getPending(g.id).catchError((_) => <PendingRequest>[])),
      ));
      final mutedEntries = await Future.wait(groups.map(
        (g) async => MapEntry(g.id, await _api.getMuted(g.id).catchError((_) => false)),
      ));
      if (!mounted) return;
      setState(() {
        _groups = groups;
        _home = home;
        _pending = Map.fromEntries(pendingEntries);
        _muted = Map.fromEntries(mutedEntries);
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _loadUnread() async {
    try {
      final n = await _api.unreadCount();
      if (mounted) setState(() => _unread = n);
    } catch (_) {}
  }

  Future<void> _run(Future<void> Function() action, {String? success}) async {
    try {
      await action();
      if (success != null && mounted) showMessage(context, success);
      await _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  // Shows the club first, then sends the request if they ask to join
  Future<void> _join(String code) async {
    final guest = code.startsWith('guest:') ? code.substring(6) : guestCodeFromText(code);
    if (guest != null) {
      final id = await showGuestPassPreview(context, guest);
      if (id != null && mounted) {
        await Navigator.pushNamed(context, '/session/$id');
        _load();
      }
      return;
    }
    final message = await showJoinPreview(context, code);
    if (message != null && mounted) showMessage(context, message);
  }

  Future<void> _openInvite(Group g) async {
    final changed = await showInviteSheet(context, g);
    if (changed != null && mounted) {
      setState(() => _groups = _groups?.map((x) => x.id == changed.id ? changed : x).toList());
    }
  }

  Future<void> _openClub(Group g) async {
    final result = await Navigator.of(context).push<ClubPageResult>(MaterialPageRoute(builder: (_) => ClubScreen(group: g)));
    if (!mounted) return;
    if (result == ClubPageResult.startNight) {
      await _startSession(g);
    } else {
      _load();
    }
  }

  Future<void> _showCreate() async {
    final name = TextEditingController();
    var mode = 'solo';
    var layout = 'poster';
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => _Sheet(
          title: 'Start a Club',
          children: [
            TextField(
                controller: name,
                autofocus: true,
                maxLength: 50,
                decoration: InputDecoration(labelText: tr('Club Name'), hintText: tr('Friday Night Picks'))),
            const SizedBox(height: AppSpace.sm),
            Text('Default Watch Mode', style: TextStyle(color: AppColors.text2)),
            const SizedBox(height: AppSpace.sm),
            ModePicker(value: mode, onChanged: (v) => setSheet(() => mode = v)),
            const SizedBox(height: AppSpace.lg),
            Text('Which Club Page Design Do You Like Better?', style: TextStyle(color: AppColors.text2)),
            const SizedBox(height: AppSpace.sm),
            LayoutPicker(value: layout, onChanged: (v) => setSheet(() => layout = v)),
            const SizedBox(height: AppSpace.xs),
            Text('You can change it later from the club page.', style: TextStyle(color: AppColors.text3, fontSize: 12)),
            const SizedBox(height: AppSpace.xl),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, true),
              style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              child: const Text('Create Club'),
            ),
          ],
        ),
      ),
    );
    if (created == true && name.text.trim().length >= 2) {
      try {
        final club = await _api.createGroup(name.text.trim(), mode, layout: layout);
        await _load();
        if (mounted) await _openInvite(club);
      } on ApiException catch (e) {
        if (mounted) showMessage(context, e.message);
      }
    }
  }

  Future<void> _showJoin() async {
    final code = TextEditingController();
    final go = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _Sheet(
        title: 'Join a Club',
        children: [
          Text('Got an invite link? Tap it, or paste it here.', style: TextStyle(color: AppColors.text2)),
          const SizedBox(height: AppSpace.md),
          TextField(
            controller: code,
            autofocus: true,
            keyboardType: TextInputType.url,
            autocorrect: false,
            enableSuggestions: false,
            decoration: InputDecoration(labelText: tr('Invite Link'), hintText: tr('Paste an invite link')),
          ),
          const SizedBox(height: AppSpace.lg),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: const Text('Open Invite'),
          ),
        ],
      ),
    );
    if (go == true && (guestCodeFromText(code.text) != null || normalizeInviteCode(code.text).length >= 6)) await _join(code.text);
  }

  Future<void> _startSession(Group g) async {
    var mode = g.defaultWatchModel;
    var deadline = 7;
    var rewatch = false;
    final go = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => _Sheet(
          title: 'Start a Movie Night',
          children: [
            if (g.isLeader) ...[
              ModePicker(value: mode, onChanged: (v) => setSheet(() => mode = v)),
              if (mode == 'solo') ...[
                const SizedBox(height: AppSpace.md),
                Wrap(
                  spacing: AppSpace.sm,
                  children: deadlineOptions
                      .map((o) => ChoiceChip(
                            label: Text(o.value),
                            selected: deadline == o.key,
                            onSelected: (_) => setSheet(() => deadline = o.key),
                          ))
                      .toList(),
                ),
              ],
              const SizedBox(height: AppSpace.sm),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: rewatch,
                onChanged: (v) => setSheet(() => rewatch = v),
                title: const Text('Rewatch Night'),
                subtitle: const Text('Once a year, bring back a movie the club already watched'),
              ),
            ] else
              Text(
                "Uses the club's default, ${watchModeInfo(g.defaultWatchModel).name}: ${watchModeInfo(g.defaultWatchModel).description} The leader can change it before the pick.",
                style: TextStyle(color: AppColors.text2),
              ),
            const SizedBox(height: AppSpace.xl),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, true),
              style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              child: const Text('Start'),
            ),
          ],
        ),
      ),
    );
    if (go != true) return;
    try {
      final id = await _api.createSession(g.id,
          watchModel: g.isLeader ? mode : null, deadlineDays: g.isLeader ? deadline : null, rewatch: g.isLeader && rewatch);
      if (mounted) await Navigator.pushNamed(context, '/session/$id');
      _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _openSession(int id) async {
    await Navigator.pushNamed(context, '/session/$id');
    _load();
  }

  Future<void> _openNotifications() async {
    await Navigator.pushNamed(context, '/notifications');
    _loadUnread();
    _load();
  }

  List<Widget> _pendingTiles() {
    final tiles = <Widget>[];
    _pending.forEach((groupId, list) {
      final matches = _groups?.where((g) => g.id == groupId) ?? const <Group>[];
      final group = matches.isEmpty ? null : matches.first;
      for (final r in list) {
        tiles.add(Container(
          margin: const EdgeInsets.only(bottom: AppSpace.sm),
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.md, vertical: AppSpace.sm),
          decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(8)),
          child: Row(children: [
            Avatar(r.username),
            const SizedBox(width: AppSpace.md),
            Expanded(
              child: Text.rich(TextSpan(children: [
                TextSpan(text: r.username, style: const TextStyle(fontWeight: FontWeight.w700)),
                TextSpan(
                    text: ' wants to join ${group?.name ?? 'your club'}', style: TextStyle(color: AppColors.text2)),
              ])),
            ),
            IconButton(
              tooltip: tr('Decline'),
              icon: Icon(Icons.close, color: AppColors.text2),
              onPressed: () => _run(() => _api.decidePending(groupId, r.id, 'deny'),
                  success: 'Request from ${r.username} declined.'),
            ),
            IconButton.filled(
              tooltip: tr('Approve'),
              style: IconButton.styleFrom(backgroundColor: AppColors.accent),
              icon: Icon(Icons.check, color: AppColors.onAccent),
              onPressed: () =>
                  _run(() => _api.decidePending(groupId, r.id, 'approve'), success: '${r.username} is in.'),
            ),
          ]),
        ));
      }
    });
    return tiles;
  }

  Widget _homeTab(String username) {
    final groups = _groups ?? const <Group>[];
    final featured = featuredNight(_home.active);
    final others = _home.active.where((a) => featured == null || a.sessionId != featured.sessionId).toList();
    final pending = _pendingTiles();

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: EdgeInsets.zero,
        children: [
          _Banner(
            night: featured,
            username: username,
            hasClubs: groups.isNotEmpty,
            onOpen: featured == null ? null : () => _openSession(featured.sessionId),
            onStart: () => setState(() => _tab = 1),
            onProfile: () => setState(() => _tab = 3),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.md)],
              if (_groups == null && _error == null)
                const Padding(padding: EdgeInsets.all(AppSpace.xxl), child: Center(child: CircularProgressIndicator())),
              ...others
                  .where((n) => !n.picked)
                  .map((n) => _SpinPrompt(night: n, onTap: () => _openSession(n.sessionId))),
              if (pending.isNotEmpty) ...[
                const SizedBox(height: AppSpace.sm),
                const _ShelfTitle('Waiting for Your OK'),
                ...pending,
              ],
              if (groups.isNotEmpty) ...[
                const SizedBox(height: AppSpace.md),
                const _ShelfTitle('Your Clubs'),
              ],
            ]),
          ),
          if (groups.isNotEmpty)
            SizedBox(
              height: 112,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
                children: [
                  ...groups.map((g) => _ClubBubble(
                        name: g.name,
                        art: ClubArt(g.name, size: 64, radius: 32),
                        onTap: g.activeSessionId != null
                            ? () => _openSession(g.activeSessionId!)
                            : () => setState(() => _tab = 1),
                      )),
                  _ClubBubble(
                    name: 'New Club',
                    art: Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: AppColors.text3)),
                      child: Icon(Icons.add, color: AppColors.text2),
                    ),
                    onTap: _showCreate,
                  ),
                ],
              ),
            ),
          if (others.where((n) => n.picked).isNotEmpty) ...[
            const SizedBox(height: AppSpace.md),
            const Padding(
                padding: EdgeInsets.symmetric(horizontal: AppSpace.lg), child: _ShelfTitle('Other Movie Nights')),
            _Shelf(
                items: others.where((n) => n.picked).toList(),
                onTap: (n) => _openSession(n.sessionId),
                subtitle: (n) => n.groupName,
                titleIsMovie: true),
          ],
          if (_home.recent.isNotEmpty) ...[
            const SizedBox(height: AppSpace.md),
            const Padding(padding: EdgeInsets.symmetric(horizontal: AppSpace.lg), child: _ShelfTitle('Past Picks')),
            _Shelf(items: _home.recent, titleIsMovie: true, subtitle: (n) => n.groupName),
          ],
          const SizedBox(height: AppSpace.xl),
        ],
      ),
    );
  }

  Widget _clubsTab() {
    final t = Theme.of(context).textTheme;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.lg, AppSpace.lg, 96),
        children: [
          Text('Your Clubs', style: t.headlineMedium),
          const SizedBox(height: AppSpace.lg),
          if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.lg)],
          if (_groups != null && _groups!.isEmpty)
            EmptyState(
              icon: Icons.movie_outlined,
              title: 'No Clubs Yet',
              message: tr('Start one, or ask a friend for an invite link.'),
              action: _ClubActions(onNew: _showCreate, onJoin: _showJoin),
            ),
          ...?_groups?.map((g) => Padding(
                padding: const EdgeInsets.only(bottom: AppSpace.lg),
                child: _GroupCard(
                  group: g,
                  onClub: () => _openClub(g),
                  muted: _muted[g.id] ?? false,
                  onOpen: g.activeSessionId == null ? null : () => _openSession(g.activeSessionId!),
                  onStart: () => _startSession(g),
                  onInvite: () => _openInvite(g),
                  onMute: (v) async {
                    setState(() => _muted[g.id] = v);
                    try {
                      await _api.setMuted(g.id, v);
                    } on ApiException catch (e) {
                      if (!mounted) return;
                      setState(() => _muted[g.id] = !v);
                      showMessage(context, e.message);
                    }
                  },
                ),
              )),
          if (_groups != null && _groups!.isNotEmpty) _ClubActions(onNew: _showCreate, onJoin: _showJoin),
          const SizedBox(height: AppSpace.lg),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthService>().user;

    return Scaffold(
      body: IndexedStack(index: _tab, children: [
        _homeTab(user?.username ?? ''),
        SafeArea(bottom: false, child: _clubsTab()),
        const SizedBox.shrink(), // Alerts opens its own screen
        ProfileScreen(key: _profileKey),
      ]),
      bottomNavigationBar: NavigationBar(
        backgroundColor: AppColors.bg,
        indicatorColor: AppColors.surface3,
        height: 64,
        selectedIndex: _tab,
        onDestinationSelected: (i) {
          if (i == 2) {
            _openNotifications();
          } else {
            setState(() => _tab = i);
            if (i == 3) _profileKey.currentState?.load();
          }
        },
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home), label: tr('Home')),
          NavigationDestination(
              icon: const Icon(Icons.video_library_outlined), selectedIcon: const Icon(Icons.video_library), label: tr('Clubs')),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: _unread > 0,
              label: Text(_unread > 99 ? '99+' : '$_unread'),
              child: const Icon(Icons.notifications_outlined),
            ),
            label: tr('Alerts'),
            tooltip: tr(_unread > 0 ? 'Notifications, $_unread unread' : 'Notifications'),
          ),
          NavigationDestination(icon: const Icon(Icons.person_outline), selectedIcon: const Icon(Icons.person), label: tr('Profile')),
        ],
      ),
    );
  }
}

class _ShelfTitle extends StatelessWidget {
  final String text;
  const _ShelfTitle(this.text);

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: AppSpace.md),
        child: Semantics(
          header: true,
          child: Text(text, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.text)),
        ),
      );
}

class _Shelf extends StatelessWidget {
  final List<HomeNight> items;
  final ValueChanged<HomeNight>? onTap;
  final String Function(HomeNight) subtitle;
  final bool titleIsMovie;

  const _Shelf({required this.items, required this.subtitle, this.onTap, this.titleIsMovie = false});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 252,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
        itemCount: items.length,
        separatorBuilder: (_, __) => const SizedBox(width: AppSpace.md),
        itemBuilder: (context, i) {
          final n = items[i];
          final title = titleIsMovie ? (n.movieTitle ?? '') : n.groupName;
          final art = n.movieTitle != null
              ? Poster(path: n.posterPath, title: n.movieTitle!, width: 132)
              : Container(
                  width: 132,
                  height: 198,
                  alignment: Alignment.center,
                  decoration:
                      BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(AppRadius.md)),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    ClubArt(n.groupName, size: 64, radius: 32),
                    const SizedBox(height: AppSpace.sm),
                    Text('Wheel not spun yet',
                        style: TextStyle(color: AppColors.text2, fontSize: 12, fontWeight: FontWeight.w700)),
                  ]),
                );
          return Semantics(
            button: onTap != null,
            label: tr('$title, ${subtitle(n)}'),
            excludeSemantics: true,
            child: InkWell(
              onTap: onTap == null ? null : () => onTap!(n),
              borderRadius: BorderRadius.circular(AppRadius.md),
              child: SizedBox(
                width: 132,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  art,
                  const SizedBox(height: AppSpace.sm),
                  Text(title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                  Text(subtitle(n),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: AppColors.text2, fontSize: 12)),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// The current movie night, big, with the poster and the next step
class _Banner extends StatelessWidget {
  final HomeNight? night;
  final String username;
  final bool hasClubs;
  final VoidCallback? onOpen;
  final VoidCallback onStart;
  final VoidCallback onProfile;

  const _Banner(
      {required this.night,
      required this.username,
      required this.hasClubs,
      required this.onOpen,
      required this.onStart,
      required this.onProfile});

  @override
  Widget build(BuildContext context) {
    final n = night;
    final picked = n != null && n.picked;
    final top = MediaQuery.of(context).padding.top;

    Widget art;
    if (picked) {
      art = DecoratedBox(
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(AppRadius.md), boxShadow: [
          BoxShadow(color: AppColors.accentGlow, blurRadius: 60),
          const BoxShadow(color: Color(0x99000000), blurRadius: 40, offset: Offset(0, 16)),
        ]),
        child: Poster(path: n.posterPath, title: n.movieTitle!, width: 150, size: 'w500'),
      );
    } else {
      art = Container(
        width: 150,
        height: 150,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: const SweepGradient(
              colors: [Color(0xFF6B4A12), Color(0xFF5C1F22), Color(0xFF2F3A6B), Color(0xFF4A4A52), Color(0xFF6B4A12)]),
          boxShadow: [BoxShadow(color: AppColors.accentGlow, blurRadius: 60)],
        ),
        alignment: Alignment.center,
        child: Container(
          width: 56,
          height: 56,
          decoration: BoxDecoration(
              shape: BoxShape.circle, color: AppColors.bg, border: Border.all(color: AppColors.accent, width: 3)),
        ),
      );
    }

    final eyebrow = n == null ? (hasClubs ? 'No Movie Night Running' : 'Welcome') : n.groupName;
    final title = n == null
        ? (hasClubs ? 'Start the Next Movie Night' : 'Start a Movie Club')
        : (picked ? n.movieTitle! : 'What are we watching?');
    final meta = n == null
        ? 'Everyone suggests one movie, the wheel picks it, and the club watches and reviews it.'
        : picked
            ? '${timeLeft(n.deadline).isEmpty ? 'Watching' : timeLeft(n.deadline)} · ${n.watchedCount} of ${n.memberCount} watched'
            : '${n.suggestionCount} of ${n.memberCount} suggested. The wheel picks one.';
    final action = n == null
        ? (hasClubs ? 'Pick a Club to Start' : 'Create a Club')
        : (picked ? 'Open Movie Night' : (n.suggestionCount > 0 ? 'Go to the Wheel' : 'Suggest a Movie'));

    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [AppColors.banner, Color.lerp(AppColors.banner, AppColors.bg, 0.6)!, AppColors.bg],
          stops: const [0, 0.6, 1],
        ),
      ),
      padding: EdgeInsets.fromLTRB(AppSpace.lg, top + AppSpace.sm, AppSpace.lg, AppSpace.xl),
      child: Column(children: [
        Row(children: [
          const BrandMark(size: 24),
          const SizedBox(width: AppSpace.sm),
          Expanded(
            child: Text(AppColors.current.headline('Reel Society'),
                style: TextStyle(
                    fontFamily: AppColors.current.displayFont,
                    fontWeight: FontWeight.w900,
                    fontSize: 19,
                    color: AppColors.text)),
          ),
          Semantics(
            button: true,
            label: tr('Your profile'),
            child: GestureDetector(
              onTap: onProfile,
              child: CircleAvatar(
                radius: 16,
                backgroundColor: AppColors.warning,
                child: Text(username.isEmpty ? '?' : username[0].toUpperCase(),
                    style: TextStyle(color: AppColors.bg, fontWeight: FontWeight.w800, fontSize: 14)),
              ),
            ),
          ),
        ]),
        const SizedBox(height: AppSpace.xl),
        art,
        const SizedBox(height: AppSpace.lg),
        if (AppColors.current.isMarquee) ...[
          const MarqueeLights(),
          const SizedBox(height: AppSpace.sm),
        ],
        Text(AppColors.current.isMarquee ? eyebrow.toUpperCase() : eyebrow,
            textAlign: TextAlign.center,
            style: TextStyle(
                color: AppColors.highlight,
                fontSize: AppColors.current.isMarquee ? 11 : 14,
                fontWeight: FontWeight.w800,
                letterSpacing: AppColors.current.isMarquee ? 1.6 : 0)),
        const SizedBox(height: AppSpace.xs),
        Semantics(
          header: true,
          child: Text(AppColors.current.headline(title),
              textAlign: TextAlign.center,
              style: TextStyle(
                  fontFamily: AppColors.current.displayFont,
                  fontSize: AppColors.current.isMarquee ? 40 : 34,
                  fontWeight: AppColors.current.isMarquee ? FontWeight.w900 : FontWeight.w700,
                  letterSpacing: AppColors.current.isMarquee ? 0.3 : -0.6,
                  height: 1.02,
                  color: AppColors.text)),
        ),
        const SizedBox(height: AppSpace.sm),
        Text(meta,
            textAlign: TextAlign.center,
            style: TextStyle(color: Color.lerp(AppColors.text, AppColors.bg, 0.16), fontSize: 13)),
        const SizedBox(height: AppSpace.lg),
        SizedBox(
          width: double.infinity,
          child: ElevatedButton.icon(
            onPressed: onOpen ?? onStart,
            icon: Icon(n == null ? Icons.add : Icons.play_arrow_rounded),
            label: Text(action),
            style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
          ),
        ),
      ]),
    );
  }
}

/// A club whose wheel is waiting, as a one-line prompt under the banner
class _SpinPrompt extends StatelessWidget {
  final HomeNight night;
  final VoidCallback onTap;

  const _SpinPrompt({required this.night, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final ready = night.suggestionCount >= 2;
    return Container(
      margin: const EdgeInsets.only(bottom: AppSpace.sm),
      padding: const EdgeInsets.all(AppSpace.md),
      decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(10)),
      child: Row(children: [
        ClubArt(night.groupName, size: 40, radius: 20),
        const SizedBox(width: AppSpace.md),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(night.groupName, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
            Text(homeLine(night), style: TextStyle(color: AppColors.text2, fontSize: 12)),
          ]),
        ),
        FilledButton(
          onPressed: onTap,
          style: FilledButton.styleFrom(
              backgroundColor: AppColors.text, foregroundColor: AppColors.bg, minimumSize: const Size(64, 44)),
          child: Text(ready ? 'Spin' : 'Suggest'),
        ),
      ]),
    );
  }
}

class _ClubBubble extends StatelessWidget {
  final String name;
  final Widget art;
  final VoidCallback onTap;

  const _ClubBubble({required this.name, required this.art, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: name,
      excludeSemantics: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadius.md),
        child: SizedBox(
          width: 84,
          child: Column(children: [
            art,
            const SizedBox(height: 6),
            Text(name,
                maxLines: 2,
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, height: 1.2)),
          ]),
        ),
      ),
    );
  }
}

class _GroupCard extends StatelessWidget {
  final Group group;
  final bool muted;
  final VoidCallback? onOpen;
  final VoidCallback onStart;
  final VoidCallback onClub;
  final VoidCallback onInvite;
  final ValueChanged<bool> onMute;

  const _GroupCard(
      {required this.group,
      required this.muted,
      required this.onOpen,
      required this.onStart,
      required this.onInvite,
      required this.onMute,
      required this.onClub});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final canStart = group.memberCount >= 2;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onClub,
        child: Padding(
        padding: const EdgeInsets.all(AppSpace.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              ClubArt(group.name, size: 56),
              const SizedBox(width: AppSpace.md),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(group.name, style: t.titleLarge),
                  const SizedBox(height: AppSpace.xs),
                  Wrap(
                      spacing: AppSpace.sm,
                      runSpacing: AppSpace.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text('${group.memberCount} member${group.memberCount == 1 ? '' : 's'}',
                            style: TextStyle(color: AppColors.text2)),
                        if (group.isLeader) const StatusPill.accent('Leader'),
                        if (group.activeSessionId != null) const StatusPill.success('Movie night on'),
                      ]),
                ]),
              ),
            ]),
            const SizedBox(height: AppSpace.md),
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                  onPressed: onInvite,
                  icon: const Icon(Icons.person_add_alt_1, size: 18),
                  label: const Text('Invite Friends')),
            ),
            const SizedBox(height: AppSpace.md),
            SizedBox(
              width: double.infinity,
              child: onOpen != null
                  ? ElevatedButton(onPressed: onOpen, child: const Text('Open Movie Night'))
                  : OutlinedButton(
                      onPressed: canStart ? onStart : null,
                      child: Text(canStart ? 'Start a Movie Night' : 'Needs 2 Members to Start')),
            ),
            const SizedBox(height: AppSpace.xs),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text("Mute This Club's Notifications", style: TextStyle(color: AppColors.text2)),
              value: muted,
              onChanged: onMute,
            ),
          ],
        ),
      ),
      ),
    );
  }
}

/// Solo / Party toggle, shared with the session screen
class ModePicker extends StatelessWidget {
  final String value;
  final ValueChanged<String> onChanged;

  const ModePicker({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(AppColors.current.cardRadius);
    return Column(
      children: [
        for (final m in watchModes) ...[
          Semantics(
            selected: value == m.id,
            button: true,
            child: Material(
              color: AppColors.surface2,
              shape: RoundedRectangleBorder(
                borderRadius: radius,
                side: BorderSide(
                    color: value == m.id ? AppColors.accent : AppColors.border, width: value == m.id ? 2 : 1),
              ),
              child: InkWell(
                borderRadius: radius,
                onTap: () => onChanged(m.id),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(m.id == 'party' ? Icons.groups_outlined : Icons.person_outline,
                        color: value == m.id ? AppColors.accentText : AppColors.text2),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(m.name, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800)),
                        const SizedBox(height: 2),
                        Text(m.description, style: TextStyle(color: AppColors.text2, height: 1.3)),
                      ]),
                    ),
                    if (value == m.id) ...[
                      const SizedBox(width: 8),
                      Icon(Icons.check_circle, color: AppColors.accentText, size: 20),
                    ],
                  ]),
                ),
              ),
            ),
          ),
          if (m != watchModes.last) const SizedBox(height: AppSpace.sm),
        ],
      ],
    );
  }
}

/// New club and Join a club, side by side at the end of the Clubs list
class _ClubActions extends StatelessWidget {
  final VoidCallback onNew;
  final VoidCallback onJoin;

  const _ClubActions({required this.onNew, required this.onJoin});

  @override
  Widget build(BuildContext context) {
    return Row(children: [
      Expanded(
        child: ElevatedButton.icon(
          onPressed: onNew,
          style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          icon: const Icon(Icons.add, size: 20),
          label: const Text('New Club'),
        ),
      ),
      const SizedBox(width: AppSpace.md),
      Expanded(
        child: OutlinedButton.icon(
          onPressed: onJoin,
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          icon: const Icon(Icons.link, size: 20),
          label: const Text('Join a Club'),
        ),
      ),
    ]);
  }
}

class _Sheet extends StatelessWidget {
  final String title;
  final List<Widget> children;

  const _Sheet({required this.title, required this.children});

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
          AppSpace.xl, AppSpace.xl, AppSpace.xl, AppSpace.xl + MediaQuery.of(context).viewInsets.bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: AppSpace.lg),
          ...children
        ],
      ),
    );
  }
}
