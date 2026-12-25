import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';

const _typeLabels = {
  'movie_selected': 'A movie was picked',
  'user_watched': 'Someone watched the movie',
  'review_submitted': 'New video reviews',
  'chat_message': 'Chat messages',
  'deadline_warning': 'Deadline warnings',
  'missing_review': 'Review reminders',
  'voting_opened': 'Voting opened',
  'watch_time_selected': 'Watch time chosen',
  'watch_time_reminder': 'Watch party reminders',
  'pending_member': 'Join requests (leaders)',
  'member_approved': 'You were accepted',
  'member_joined': 'New members',
  'member_denied': 'Requests declined',
  'deadline_extended': 'Deadline extended',
  'session_closed': 'Movie night closed',
};

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<AppNotification>? _items;
  Map<String, bool> _prefs = {};
  String? _error;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _load();
    _api.getPreferences().then((p) {
      if (mounted) setState(() => _prefs = p);
    }).catchError((_) {});
  }

  Future<void> _load() async {
    try {
      final items = await _api.getNotifications();
      if (mounted) {
        setState(() {
          _items = items;
          _error = null;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _items ??= [];
          _error = e.message;
        });
      }
    }
  }

  Future<void> _open(AppNotification n) async {
    if (!n.isRead) {
      _api.markRead(n.id).catchError((_) {});
      setState(() => _items = _items!.map((x) => x.id == n.id ? x.read() : x).toList());
    }
    if (n.sessionId != null) {
      Navigator.pushNamed(context, '/session/${n.sessionId}');
    } else if (n.groupId != null) {
      Navigator.pop(context);
    }
  }

  Future<void> _readAll() async {
    try {
      await _api.markAllRead();
      setState(() => _items = _items?.map((x) => x.read()).toList());
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _toggle(String type, bool enabled) async {
    setState(() => _prefs[type] = enabled);
    try {
      await _api.setPreference(type, enabled);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _prefs[type] = !enabled);
      showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final unread = _items?.where((n) => !n.isRead).length ?? 0;
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Notifications'),
          actions: [if (unread > 0) TextButton(onPressed: _readAll, child: const Text('Mark all read'))],
          bottom: TabBar(tabs: [Tab(text: unread > 0 ? 'Inbox ($unread)' : 'Inbox'), const Tab(text: 'Settings')]),
        ),
        body: TabBarView(children: [
          RefreshIndicator(
            onRefresh: _load,
            child: _items == null
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.all(AppSpace.lg),
                    children: [
                      if (_error != null) ...[ErrorBanner(_error!, onRetry: _load), const SizedBox(height: AppSpace.md)],
                      if (_items!.isEmpty)
                        const EmptyState(icon: Icons.notifications_none, title: "You're all caught up")
                      else
                        ..._items!.map((n) => Padding(
                              padding: const EdgeInsets.only(bottom: AppSpace.xs),
                              child: Material(
                                color: n.isRead ? Colors.transparent : AppColors.accentTint,
                                borderRadius: BorderRadius.circular(AppRadius.md),
                                child: ListTile(
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                                  leading: Icon(n.isRead ? Icons.notifications_none : Icons.circle, size: n.isRead ? 24 : 10, color: AppColors.accentText),
                                  title: Text(n.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                                  subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Text(n.message, style: const TextStyle(color: AppColors.text2)),
                                    if (n.createdAt != null)
                                      Text(formatDateTime(context, n.createdAt), style: const TextStyle(color: AppColors.text3, fontSize: 12)),
                                  ]),
                                  onTap: () => _open(n),
                                ),
                              ),
                            )),
                    ],
                  ),
          ),
          ListView(
            padding: const EdgeInsets.all(AppSpace.lg),
            children: [
              const Text('Choose what you hear about. You can also mute a whole club from its card.', style: TextStyle(color: AppColors.text2)),
              const SizedBox(height: AppSpace.md),
              ..._typeLabels.entries.map((e) => SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(e.value),
                    value: _prefs[e.key] ?? true,
                    onChanged: (v) => _toggle(e.key, v),
                  )),
            ],
          ),
        ]),
      ),
    );
  }
}
