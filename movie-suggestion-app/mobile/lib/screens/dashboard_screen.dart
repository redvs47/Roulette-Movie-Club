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
import '../widgets/common.dart';
import 'auth_screen.dart';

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
      final groups = await _api.getGroups();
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

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthService>().user;
    final t = Theme.of(context).textTheme;
    final pendingTiles = <Widget>[];
    _pending.forEach((groupId, list) {
      final matches = _groups?.where((g) => g.id == groupId) ?? const <Group>[];
      final group = matches.isEmpty ? null : matches.first;
      for (final r in list) {
        pendingTiles.add(ListTile(
          contentPadding: EdgeInsets.zero,
          leading: Avatar(r.username),
          title: Text(r.username, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text('wants to join ${group?.name ?? 'your club'}'),
          trailing: Wrap(spacing: AppSpace.xs, children: [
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

    return Scaffold(
      appBar: AppBar(
        title: const Row(children: [BrandMark(size: 26), SizedBox(width: AppSpace.sm), Text('Roulette Movie Club')]),
        actions: [
          IconButton(
            tooltip: _unread > 0 ? 'Notifications, $_unread unread' : 'Notifications',
            icon: Badge(isLabelVisible: _unread > 0, label: Text('$_unread'), backgroundColor: AppColors.accent, child: const Icon(Icons.notifications_outlined)),
            onPressed: () async {
              await Navigator.pushNamed(context, '/notifications');
              _loadUnread();
              _load();
            },
          ),
          PopupMenuButton<String>(
            tooltip: 'Account',
            onSelected: (v) {
              if (v == 'logout') context.read<AuthService>().logout();
            },
            itemBuilder: (_) => [
              PopupMenuItem(enabled: false, child: Text(user?.username ?? '')),
              const PopupMenuItem(value: 'logout', child: Text('Log out')),
            ],
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showCreate,
        backgroundColor: AppColors.accent,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add),
        label: const Text('New club', style: TextStyle(fontWeight: FontWeight.w700)),
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.sm, AppSpace.lg, 96),
          children: [
            Text('Hey ${user?.username ?? ''}'.toUpperCase(),
                style: const TextStyle(color: AppColors.text2, fontSize: 12, fontWeight: FontWeight.w800, letterSpacing: 1.4)),
            const SizedBox(height: AppSpace.xs),
            Text('Your clubs', style: t.headlineMedium),
            const SizedBox(height: AppSpace.lg),
            if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.lg)],
            if (pendingTiles.isNotEmpty) ...[
              SectionCard(title: 'Waiting for your OK', child: Column(children: pendingTiles)),
              const SizedBox(height: AppSpace.lg),
            ],
            if (_groups == null && _error == null)
              const Padding(padding: EdgeInsets.all(AppSpace.xxl), child: Center(child: CircularProgressIndicator()))
            else if (_groups != null && _groups!.isEmpty)
              EmptyState(
                icon: Icons.movie_outlined,
                title: 'No clubs yet',
                message: 'Start one, or ask a friend for their invite code.',
                action: OutlinedButton(onPressed: _showJoin, child: const Text('Join with a code')),
              )
            else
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
            Text(group.name, style: t.titleLarge),
            const SizedBox(height: AppSpace.xs),
            Wrap(spacing: AppSpace.sm, runSpacing: AppSpace.xs, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text('${group.memberCount} member${group.memberCount == 1 ? '' : 's'}', style: const TextStyle(color: AppColors.text2)),
              if (group.isLeader) const StatusPill.accent('Leader'),
              if (group.activeSessionId != null) const StatusPill.success('Movie night on'),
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
