import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import 'common.dart';

/// Watch date (Solo Mode), "I've watched the movie", and who's watched
class WatchPanel extends StatefulWidget {
  final MovieSession session;
  final SessionView view;
  final VoidCallback onChanged;

  const WatchPanel({super.key, required this.session, required this.view, required this.onChanged});

  @override
  State<WatchPanel> createState() => _WatchPanelState();
}

class _WatchPanelState extends State<WatchPanel> {
  List<MemberStatus>? _members;
  Timer? _poll;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _load();
    _poll = Timer.periodic(const Duration(seconds: 15), (_) => _load());
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final m = await _api.getWatchStatus(widget.session.id);
      if (mounted) setState(() => _members = m);
    } catch (_) {
      if (mounted && _members == null) setState(() => _members = []);
    }
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final deadline = widget.session.deadlineDate ?? now.add(const Duration(days: 21));
    final current = widget.session.me.personalWatchDate;
    final date = await showDatePicker(
      context: context,
      initialDate: current != null && current.isAfter(now) ? current : now,
      firstDate: DateTime(now.year, now.month, now.day),
      lastDate: deadline.isAfter(now) ? deadline : now,
      helpText: 'When will you watch it?',
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: current != null ? TimeOfDay.fromDateTime(current) : const TimeOfDay(hour: 20, minute: 0),
    );
    if (time == null) return;
    try {
      await _api.setWatchDate(widget.session.id, DateTime(date.year, date.month, date.day, time.hour, time.minute));
      widget.onChanged();
      _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _markWatched() async {
    try {
      await _api.markWatched(widget.session.id);
      widget.onChanged();
      _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.session;
    final v = widget.view;
    final members = _members;
    final watched = members?.where((m) => m.hasWatched).length ?? 0;
    final reviewed = members?.where((m) => m.hasReviewed).length ?? 0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionCard(
          title: s.isSolo ? 'Your Plan' : 'Watch Party',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (!s.isSolo && s.scheduledWatchTime != null)
                Text('The club is watching together on ${formatDateTime(context, s.scheduledWatchTime)}.'),
              if (s.isSolo)
                Row(children: [
                  Expanded(
                    child: Text(
                      s.me.personalWatchDate == null
                          ? 'Pick when you\u2019ll watch it${s.deadlineDate != null ? ', before ${formatDateTime(context, s.deadlineDate)}' : ''}.'
                          : 'You\u2019re watching on ${formatDateTime(context, s.me.personalWatchDate)}.',
                    ),
                  ),
                  TextButton(onPressed: _pickDate, child: Text(s.me.personalWatchDate == null ? 'Pick a Date' : 'Change')),
                ]),
              const SizedBox(height: AppSpace.md),
              if (v.canMarkWatched)
                ElevatedButton(
                  onPressed: _markWatched,
                  style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(56)),
                  child: const Text("I've watched the movie"),
                )
              else
                Container(
                  padding: const EdgeInsets.all(AppSpace.md),
                  decoration: BoxDecoration(color: AppColors.success.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(AppRadius.md)),
                  child: Text(
                    "You've watched it.${v.canReview ? ' Record your review to unlock everyone else\u2019s.' : ''}",
                    style: TextStyle(color: AppColors.success),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: AppSpace.lg),
        SectionCard(
          title: "Who's Watched",
          trailing: members == null ? null : Text('$watched/${members.length} · $reviewed reviewed', style: TextStyle(color: AppColors.text2, fontSize: 13)),
          child: members == null
              ? const Center(child: CircularProgressIndicator())
              : Column(
                  children: members
                      .map((m) => ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Avatar(m.username),
                            title: Text(m.username, style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: s.isSolo
                                ? Text(m.personalWatchDate == null ? 'No date yet' : 'Plans to watch ${formatDateTime(context, m.personalWatchDate)}')
                                : null,
                            trailing: m.hasReviewed
                                ? const StatusPill.accent('Reviewed')
                                : m.hasWatched
                                    ? const StatusPill.success('Watched')
                                    : const StatusPill('Not yet'),
                          ))
                      .toList(),
                ),
        ),
      ],
    );
  }
}
