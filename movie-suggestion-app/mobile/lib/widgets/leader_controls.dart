import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';

class LeaderControls extends StatelessWidget {
  final MovieSession session;
  final VoidCallback onChanged;
  final VoidCallback? onRespin;

  const LeaderControls({super.key, required this.session, required this.onChanged, this.onRespin});

  Future<void> _run(BuildContext context, Future<void> Function() action, String done) async {
    try {
      await action();
      if (context.mounted) showMessage(context, done);
      onChanged();
    } on ApiException catch (e) {
      if (context.mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<ApiService>();
    final canExtend = session.status == 'voting' || session.status == 'watching';
    return SectionCard(
      title: 'Leader Controls',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (canExtend) ...[
            Text(
              session.deadlineDate != null ? 'Deadline: ${formatDateTime(context, session.deadlineDate)}' : 'No deadline set yet.',
              style: TextStyle(color: AppColors.text2),
            ),
            const SizedBox(height: AppSpace.sm),
            Wrap(
              spacing: AppSpace.sm,
              children: [1, 3, 7]
                  .map((d) => OutlinedButton(
                        onPressed: () => _run(context, () => api.extendDeadline(session.id, d), 'Deadline extended by $d day${d == 1 ? '' : 's'}.'),
                        child: Text('+$d day${d == 1 ? '' : 's'}'),
                      ))
                  .toList(),
            ),
            const SizedBox(height: AppSpace.md),
          ],
          if (session.canRespin && onRespin != null) ...[
            OutlinedButton.icon(
              icon: const Icon(Icons.casino_outlined),
              label: const Text('Re-spin the Movie'),
              onPressed: () async {
                final yes = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: const Text('Spin again?'),
                    content: const Text("The wheel picks a different movie. Everyone's watch dates and \"watched\" marks reset."),
                    actions: [
                      TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep This Movie')),
                      TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Re-spin')),
                    ],
                  ),
                );
                if (yes == true) onRespin!();
              },
            ),
            Padding(
              padding: const EdgeInsets.only(top: AppSpace.xs, bottom: AppSpace.md),
              child: Text('Available until someone posts a review.', style: TextStyle(color: AppColors.text3, fontSize: 12)),
            ),
          ],
          OutlinedButton(
            style: OutlinedButton.styleFrom(foregroundColor: AppColors.danger, side: BorderSide(color: AppColors.danger)),
            onPressed: () async {
              final yes = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: const Text('Close this movie night?'),
                  content: const Text('It closes for everyone. Members can still read the chat.'),
                  actions: [
                    TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep It Open')),
                    TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text('Close It', style: TextStyle(color: AppColors.danger))),
                  ],
                ),
              );
              if (yes == true && context.mounted) await _run(context, () => api.closeSession(session.id), 'Movie night closed.');
            },
            child: const Text('Close Movie Night'),
          ),
        ],
      ),
    );
  }
}
