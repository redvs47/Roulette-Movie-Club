import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../config/app_config.dart';
import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../services/pending_invite.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import '../widgets/club_art.dart';
import '../widgets/common.dart';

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
  String _filter = 'all';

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

  Future<void> _join(String code) async {
    try {
      final name = await _api.joinGroup(code);
      if (mounted) showMessage(context, 'Request sent to $name. The leader will approve you.');
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _showCreate() async {
    final name = TextEditingController();
    var mode = 'solo';
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => _Sheet(
          title: 'Start a club',
          children: [
            TextField(controller: name, autofocus: true, maxLength: 50, decoration: const InputDecoration(labelText: 'Club name', hintText: 'Friday Night Picks')),
            const SizedBox(height: AppSpace.sm),
            const Text('Default watch mode', style: TextStyle(color: AppColors.text2)),
            const SizedBox(height: AppSpace.sm),
            ModePicker(value: mode, onChanged: (v) => setSheet(() => mode = v)),
            const SizedBox(height: AppSpace.xl),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, true),
              style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              child: const Text('Create club'),
            ),
          ],
        ),
      ),
    );
    if (created == true && name.text.trim().length >= 2) {
      await _run(() => _api.createGroup(name.text.trim(), mode), success: 'Club created. Share the invite code to bring people in.');
    }
  }

  Future<void> _showJoin() async {
    final code = TextEditingController();
    final go = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _Sheet(
        title: 'Join a club',
        children: [
          TextField(
            controller: code,
            autofocus: true,
            maxLength: 8,
            textCapitalization: TextCapitalization.characters,
            style: const TextStyle(letterSpacing: 3, fontWeight: FontWeight.w700),
            decoration: const InputDecoration(labelText: 'Invite code', hintText: 'A1B2C3D4'),
          ),
          const SizedBox(height: AppSpace.lg),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: const Text('Request to join'),
          ),
        ],
      ),
    );
    if (go == true && code.text.trim().length >= 4) await _join(code.text);
  }

  Future<void> _startSession(Group g) async {
    var mode = g.defaultWatchModel;
    var deadline = 7;
    final go = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => _Sheet(
          title: 'Start a movie night',
          children: [
            if (g.isLeader) ...[
              ModePicker(value: mode, onChanged: (v) => setSheet(() => mode = v)),
              const SizedBox(height: AppSpace.sm),
              Text(
                mode == 'solo' ? 'Everyone watches on their own before a deadline.' : 'The club votes on a time to watch together.',
                style: const TextStyle(color: AppColors.text2),
              ),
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
            ] else
              const Text("Uses the club's default mode. The leader can change it before the pick.", style: TextStyle(color: AppColors.text2)),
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
      final id = await _api.createSession(g.id, watchModel: g.isLeader ? mode : null, deadlineDays: g.isLeader ? deadline : null);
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
                TextSpan(text: ' wants to join ${group?.name ?? 'your club'}', style: const TextStyle(color: AppColors.text2)),
              ])),
            ),
            IconButton(
              tooltip: 'Decline',
              icon: const Icon(Icons.close, color: AppColors.text2),
              onPressed: () => _run(() => _api.decidePending(groupId, r.id, 'deny'), success: 'Request from ${r.username} declined.'),
            ),
            IconButton.filled(
              tooltip: 'Approve',
              style: IconButton.styleFrom(backgroundColor: AppColors.accent),
              icon: const Icon(Icons.check, color: Colors.white),
              onPressed: () => _run(() => _api.decidePending(groupId, r.id, 'approve'), success: '${r.username} is in.'),
            ),
          ]),
        ));
      }
    });
    return tiles;
  }

  HomeNight? _activeFor(Group g) {
    for (final a in _home.active) {
      if (a.groupId == g.id) return a;
    }
    return null;
  }

  Widget _homeTab(String username) {
    final groups = _groups ?? const <Group>[];
    final shown = groups.where((g) {
      final a = _activeFor(g);
      if (_filter == 'watching') return a != null && a.picked;
      if (_filter == 'suggesting') return a != null && a.status == 'collecting_suggestions';
      return true;
    }).toList();
    final tiles = <Widget>[
      ...shown.map((g) {
        final a = _activeFor(g);
        return _QuickTile(
          leading: ClubArt(g.name, size: 56, radius: 0),
          label: g.name,
          semantics: a == null ? '${g.name}, no movie night yet' : '${g.name}, ${homeLine(a)}',
          onTap: g.activeSessionId != null ? () => _openSession(g.activeSessionId!) : () => setState(() => _tab = 1),
        );
      }),
      if (_filter == 'all')
        _QuickTile(
          leading: const SizedBox(width: 44, child: Icon(Icons.add, color: AppColors.text)),
          label: 'Start or join',
          semantics: 'Start or join a club',
          onTap: () => setState(() => _tab = 1),
        ),
    ];
    final rows = <Widget>[];
    for (var i = 0; i < tiles.length; i += 2) {
      rows.add(Padding(
        padding: const EdgeInsets.only(bottom: AppSpace.sm),
        child: Row(children: [
          Expanded(child: tiles[i]),
          const SizedBox(width: AppSpace.sm),
          Expanded(child: i + 1 < tiles.length ? tiles[i + 1] : const SizedBox.shrink()),
        ]),
      ));
    }
    final pending = _pendingTiles();

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.only(bottom: AppSpace.xl),
        children: [
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x80027AC3), AppColors.bg]),
            ),
            padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.md, AppSpace.lg, AppSpace.sm),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Semantics(
                  label: 'Signed in as $username',
                  child: CircleAvatar(
                    radius: 16,
                    backgroundColor: AppColors.warning,
                    child: Text(username.isEmpty ? '?' : username[0].toUpperCase(),
                        style: const TextStyle(color: AppColors.bg, fontWeight: FontWeight.w800, fontSize: 14)),
                  ),
                ),
                const SizedBox(width: AppSpace.md),
                Expanded(
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(children: [
                      for (final f in const [('all', 'All'), ('watching', 'Watching'), ('suggesting', 'Suggesting')])
                        Padding(
                          padding: const EdgeInsets.only(right: AppSpace.sm),
                          child: ChoiceChip(
                            label: Text(f.$2),
                            selected: _filter == f.$1,
                            showCheckmark: false,
                            selectedColor: AppColors.accent,
                            backgroundColor: AppColors.surface3,
                            side: BorderSide.none,
                            shape: const StadiumBorder(),
                            labelStyle: TextStyle(color: _filter == f.$1 ? Colors.white : AppColors.text, fontWeight: FontWeight.w600),
                            onSelected: (_) => setState(() => _filter = f.$1),
                          ),
                        ),
                    ]),
                  ),
                ),
                PopupMenuButton<String>(
                  tooltip: 'Account',
                  icon: const Icon(Icons.more_vert),
                  onSelected: (v) {
                    if (v == 'logout') context.read<AuthService>().logout();
                  },
                  itemBuilder: (_) => const [PopupMenuItem(value: 'logout', child: Text('Log out'))],
                ),
              ]),
              const SizedBox(height: AppSpace.md),
              Text('${greeting()}, $username',
                  style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: -0.5, color: AppColors.text)),
              const SizedBox(height: AppSpace.md),
              if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.md)],
              if (_groups == null && _error == null)
                const Padding(padding: EdgeInsets.all(AppSpace.xxl), child: Center(child: CircularProgressIndicator()))
              else
                ...rows,
            ]),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (pending.isNotEmpty) ...[
                const SizedBox(height: AppSpace.lg),
                const _ShelfTitle('Waiting for your OK'),
                ...pending,
              ],
              if (_groups != null && _groups!.isEmpty) ...[
                const SizedBox(height: AppSpace.lg),
                EmptyState(
                  icon: Icons.movie_outlined,
                  title: 'No clubs yet',
                  message: 'Start one, or ask a friend for their invite code.',
                  action: OutlinedButton(onPressed: _showJoin, child: const Text('Join with a code')),
                ),
              ],
            ]),
          ),
          if (_home.active.isNotEmpty) ...[
            const SizedBox(height: AppSpace.xl),
            const Padding(padding: EdgeInsets.symmetric(horizontal: AppSpace.lg), child: _ShelfTitle('Tonight in your clubs')),
            _Shelf(items: _home.active, onTap: (n) => _openSession(n.sessionId), subtitle: (n) => n.picked ? n.movieTitle! : homeLine(n)),
          ],
          if (_home.recent.isNotEmpty) ...[
            const SizedBox(height: AppSpace.lg),
            const Padding(padding: EdgeInsets.symmetric(horizontal: AppSpace.lg), child: _ShelfTitle('Recently watched together')),
            _Shelf(items: _home.recent, titleIsMovie: true, subtitle: (n) => n.groupName),
          ],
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
          Text('Your clubs', style: t.headlineMedium),
          const SizedBox(height: AppSpace.lg),
          if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.lg)],
          if (_groups != null && _groups!.isEmpty)
            EmptyState(
              icon: Icons.movie_outlined,
              title: 'No clubs yet',
              message: 'Start one, or ask a friend for their invite code.',
              action: OutlinedButton(onPressed: _showJoin, child: const Text('Join with a code')),
            ),
          ...?_groups?.map((g) => Padding(
                padding: const EdgeInsets.only(bottom: AppSpace.lg),
                child: _GroupCard(
                  group: g,
                  muted: _muted[g.id] ?? false,
                  onOpen: g.activeSessionId == null ? null : () => _openSession(g.activeSessionId!),
                  onStart: () => _startSession(g),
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
          if (_groups != null && _groups!.isNotEmpty)
            OutlinedButton.icon(onPressed: _showJoin, icon: const Icon(Icons.group_add_outlined), label: const Text('Join another club')),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthService>().user;
    final night = nowWatching(_home.active);

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: IndexedStack(index: _tab, children: [_homeTab(user?.username ?? ''), _clubsTab()]),
      ),
      floatingActionButton: _tab == 1
          ? FloatingActionButton.extended(
              onPressed: _showCreate,
              backgroundColor: AppColors.accent,
              foregroundColor: Colors.white,
              icon: const Icon(Icons.add),
              label: const Text('New club', style: TextStyle(fontWeight: FontWeight.w700)),
            )
          : null,
      bottomNavigationBar: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (night != null) _NowBar(night: night, onOpen: () => _openSession(night.sessionId)),
          NavigationBar(
            backgroundColor: AppColors.bg,
            indicatorColor: AppColors.surface3,
            height: 64,
            selectedIndex: _tab,
            onDestinationSelected: (i) {
              if (i == 2) {
                _openNotifications();
              } else {
                setState(() => _tab = i);
              }
            },
            destinations: [
              const NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
              const NavigationDestination(icon: Icon(Icons.video_library_outlined), selectedIcon: Icon(Icons.video_library), label: 'Clubs'),
              NavigationDestination(
                icon: Badge(
                  isLabelVisible: _unread > 0,
                  label: Text(_unread > 99 ? '99+' : '$_unread'),
                  backgroundColor: AppColors.accent,
                  child: const Icon(Icons.notifications_outlined),
                ),
                label: 'Alerts',
                tooltip: _unread > 0 ? 'Notifications, $_unread unread' : 'Notifications',
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _QuickTile extends StatelessWidget {
  final Widget leading;
  final String label;
  final String semantics;
  final VoidCallback onTap;

  const _QuickTile({required this.leading, required this.label, required this.semantics, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: semantics,
      excludeSemantics: true,
      child: Material(
        color: AppColors.surface3,
        borderRadius: BorderRadius.circular(AppRadius.sm),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox(
            height: 56,
            child: Row(children: [
              leading,
              const SizedBox(width: AppSpace.sm),
              Expanded(
                child: Text(label,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, height: 1.2, color: AppColors.text)),
              ),
              const SizedBox(width: AppSpace.sm),
            ]),
          ),
        ),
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
          child: Text(text, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.text)),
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
                  decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(AppRadius.md)),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    ClubArt(n.groupName, size: 64, radius: 32),
                    const SizedBox(height: AppSpace.sm),
                    const Text('Wheel not spun yet', style: TextStyle(color: AppColors.text2, fontSize: 12, fontWeight: FontWeight.w700)),
                  ]),
                );
          return Semantics(
            button: onTap != null,
            label: '$title, ${subtitle(n)}',
            excludeSemantics: true,
            child: InkWell(
              onTap: onTap == null ? null : () => onTap!(n),
              borderRadius: BorderRadius.circular(AppRadius.md),
              child: SizedBox(
                width: 132,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  art,
                  const SizedBox(height: AppSpace.sm),
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                  Text(subtitle(n), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: AppColors.text2, fontSize: 12)),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Keeps the movie night you're in the middle of one tap away
class _NowBar extends StatelessWidget {
  final HomeNight night;
  final VoidCallback onOpen;

  const _NowBar({required this.night, required this.onOpen});

  @override
  Widget build(BuildContext context) {
    final progress = night.memberCount == 0 ? 0.0 : night.watchedCount / night.memberCount;
    return Padding(
      padding: const EdgeInsets.fromLTRB(AppSpace.sm, 0, AppSpace.sm, AppSpace.xs),
      child: Semantics(
        button: true,
        label: 'Now watching ${night.movieTitle}, ${night.groupName}, ${homeLine(night)}. Open movie night',
        excludeSemantics: true,
        child: Material(
          color: const Color(0xFF1D4F78),
          borderRadius: BorderRadius.circular(8),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onOpen,
            child: SizedBox(
              height: 58,
              child: Stack(children: [
                Row(children: [
                  const SizedBox(width: AppSpace.sm),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: SizedBox(
                      width: 42,
                      height: 42,
                      child: night.posterPath == null
                          ? ClubArt(night.groupName, size: 42, radius: 4)
                          : Image.network(posterUrl(night.posterPath, size: 'w92'), fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => ClubArt(night.groupName, size: 42, radius: 4)),
                    ),
                  ),
                  const SizedBox(width: AppSpace.md),
                  Expanded(
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(night.movieTitle ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                      Text('${night.groupName} · ${homeLine(night).replaceFirst('Watching · ', '')}',
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xFFCFE3F2), fontSize: 12)),
                    ]),
                  ),
                  const Padding(padding: EdgeInsets.all(AppSpace.md), child: Icon(Icons.play_arrow_rounded, color: Colors.white, size: 28)),
                ]),
                Positioned(
                  left: AppSpace.sm,
                  right: AppSpace.sm,
                  bottom: 0,
                  child: LinearProgressIndicator(
                    value: progress,
                    minHeight: 2,
                    backgroundColor: const Color(0x40FFFFFF),
                    color: Colors.white,
                  ),
                ),
              ]),
            ),
          ),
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
  final ValueChanged<bool> onMute;

  const _GroupCard({required this.group, required this.muted, required this.onOpen, required this.onStart, required this.onMute});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final canStart = group.memberCount >= 2;
    return Card(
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
                  Wrap(spacing: AppSpace.sm, runSpacing: AppSpace.xs, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    Text('${group.memberCount} member${group.memberCount == 1 ? '' : 's'}', style: const TextStyle(color: AppColors.text2)),
                    if (group.isLeader) const StatusPill.accent('Leader'),
                    if (group.activeSessionId != null) const StatusPill.success('Movie night on'),
                  ]),
                ]),
              ),
            ]),
            const SizedBox(height: AppSpace.md),
            Row(children: [
              const Text('Invite code ', style: TextStyle(color: AppColors.text2)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(AppRadius.sm)),
                child: Text(group.inviteCode, style: const TextStyle(fontWeight: FontWeight.w700, letterSpacing: 2.5, fontFamily: 'monospace')),
              ),
              const Spacer(),
              TextButton.icon(
                onPressed: () {
                  Clipboard.setData(ClipboardData(text: '${AppConfig.linkScheme}://join/${group.inviteCode}'));
                  showMessage(context, 'Invite link copied. Friends can also type the code.');
                },
                icon: const Icon(Icons.copy, size: 18),
                label: const Text('Copy link'),
              ),
            ]),
            const SizedBox(height: AppSpace.md),
            SizedBox(
              width: double.infinity,
              child: onOpen != null
                  ? ElevatedButton(onPressed: onOpen, child: const Text('Open movie night'))
                  : OutlinedButton(onPressed: canStart ? onStart : null, child: Text(canStart ? 'Start a movie night' : 'Needs 2 members to start')),
            ),
            const SizedBox(height: AppSpace.xs),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: const Text("Mute this club's notifications", style: TextStyle(color: AppColors.text2)),
              value: muted,
              onChanged: onMute,
            ),
          ],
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
    return SegmentedButton<String>(
      segments: const [
        ButtonSegment(value: 'solo', label: Text('Solo Mode'), icon: Icon(Icons.person_outline)),
        ButtonSegment(value: 'party', label: Text('Party Mode'), icon: Icon(Icons.groups_outlined)),
      ],
      selected: {value},
      onSelectionChanged: (s) => onChanged(s.first),
      style: SegmentedButton.styleFrom(
        selectedBackgroundColor: AppColors.text,
        selectedForegroundColor: AppColors.bg,
        foregroundColor: AppColors.text2,
      ),
    );
  }
}

class _Sheet extends StatelessWidget {
  final String title;
  final List<Widget> children;

  const _Sheet({required this.title, required this.children});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(AppSpace.xl, AppSpace.xl, AppSpace.xl, AppSpace.xl + MediaQuery.of(context).viewInsets.bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [Text(title, style: Theme.of(context).textTheme.titleLarge), const SizedBox(height: AppSpace.lg), ...children],
      ),
    );
  }
}
