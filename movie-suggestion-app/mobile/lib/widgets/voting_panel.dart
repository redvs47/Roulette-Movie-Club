import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import 'common.dart';

/// Party Mode: leader proposes times, members vote, most votes wins
class VotingPanel extends StatefulWidget {
  final MovieSession session;
  final VoidCallback onChanged;

  const VotingPanel({super.key, required this.session, required this.onChanged});

  @override
  State<VotingPanel> createState() => _VotingPanelState();
}

class _VotingPanelState extends State<VotingPanel> {
  List<TimeSlot>? _slots;
  Set<int> _chosen = {};
  bool _saving = false;
  Timer? _poll;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _load();
    _poll = Timer.periodic(const Duration(seconds: 15), (_) => _load(keepChoice: true));
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _load({bool keepChoice = false}) async {
    try {
      final slots = await _api.getSlots(widget.session.id);
      if (!mounted) return;
      setState(() {
        _slots = slots;
        if (!keepChoice) _chosen = slots.where((s) => s.myVote).map((s) => s.id).toSet();
      });
    } on ApiException catch (e) {
      if (mounted && _slots == null) {
        setState(() => _slots = []);
        showMessage(context, e.message);
      }
    }
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await _api.vote(widget.session.id, _chosen.toList());
      await _load();
      if (mounted) showMessage(context, 'Votes saved.');
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _addTime() async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: now.add(const Duration(days: 1)),
      firstDate: now,
      lastDate: widget.session.deadlineDate ?? now.add(const Duration(days: 60)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 20, minute: 0));
    if (time == null) return;
    final when = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    try {
      await _api.addSlots(widget.session.id, [when]);
      await _load(keepChoice: true);
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _finalize() async {
    try {
      await _api.finalizeVote(widget.session.id);
      widget.onChanged();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final slots = _slots;
    if (slots == null) return const Center(child: CircularProgressIndicator());
    final days = groupSlotsByDay(slots);
    final leading = leadingSlotIds(slots).toSet();
    final saved = slots.where((s) => s.myVote).map((s) => s.id).toSet();
    final changed = saved.length != _chosen.length || !_chosen.every(saved.contains);
    final loc = MaterialLocalizations.of(context);

    return SectionCard(
      title: 'When should we watch?',
      subtitle: 'Tap every time that works for you. The time with the most votes wins.',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (days.isEmpty)
            EmptyState(
              icon: Icons.event_outlined,
              title: widget.session.isLeader ? 'Add a few times to open the vote' : 'The leader is choosing some times',
            ),
          for (final day in days) ...[
            Padding(
              padding: const EdgeInsets.only(top: AppSpace.sm, bottom: AppSpace.xs),
              child: Text(loc.formatFullDate(day.key), style: const TextStyle(color: AppColors.text2, fontWeight: FontWeight.w700, fontSize: 13)),
            ),
            for (final slot in day.value)
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpace.sm),
                child: Semantics(
                  button: true,
                  selected: _chosen.contains(slot.id),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    onTap: () => setState(() => _chosen.contains(slot.id) ? _chosen.remove(slot.id) : _chosen.add(slot.id)),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpace.md, vertical: AppSpace.md),
                      decoration: BoxDecoration(
                        color: _chosen.contains(slot.id) ? AppColors.accentTint : AppColors.surface3,
                        borderRadius: BorderRadius.circular(AppRadius.md),
                        border: Border.all(
                          color: _chosen.contains(slot.id) ? AppColors.accent : (leading.contains(slot.id) ? AppColors.success : Colors.transparent),
                          width: 2,
                        ),
                      ),
                      child: Row(children: [
                        Icon(_chosen.contains(slot.id) ? Icons.check_circle : Icons.radio_button_unchecked,
                            color: _chosen.contains(slot.id) ? AppColors.accentText : AppColors.text3, size: 20),
                        const SizedBox(width: AppSpace.sm),
                        Expanded(
                          child: Text(TimeOfDay.fromDateTime(slot.time.toLocal()).format(context), style: const TextStyle(fontWeight: FontWeight.w700)),
                        ),
                        if (leading.contains(slot.id)) const Padding(padding: EdgeInsets.only(right: 8), child: StatusPill.success('Leading')),
                        Text('${slot.voteCount} vote${slot.voteCount == 1 ? '' : 's'}', style: const TextStyle(color: AppColors.text2, fontSize: 13)),
                      ]),
                    ),
                  ),
                ),
              ),
          ],
          if (slots.isNotEmpty) ...[
            const SizedBox(height: AppSpace.sm),
            ElevatedButton(
              onPressed: (!changed || _chosen.isEmpty || _saving) ? null : _save,
              child: Text(_saving ? 'Saving…' : (saved.isEmpty ? 'Save my votes' : 'Update my votes')),
            ),
          ],
          if (widget.session.isLeader) ...[
            const SizedBox(height: AppSpace.lg),
            const Divider(),
            const SizedBox(height: AppSpace.md),
            const Text('Leader', style: TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: AppSpace.sm),
            OutlinedButton.icon(onPressed: _addTime, icon: const Icon(Icons.add), label: const Text('Add a time')),
            const SizedBox(height: AppSpace.sm),
            ElevatedButton(onPressed: leading.isEmpty ? null : _finalize, child: const Text('Lock in the winning time')),
          ],
        ],
      ),
    );
  }
}
