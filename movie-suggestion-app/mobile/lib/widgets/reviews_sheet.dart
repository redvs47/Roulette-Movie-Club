import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';
import 'night_extras.dart' show showPostActions;
import 'video_player_widget.dart';

/// Everyone's video reviews, with captions, and a way to fix your own captions
Future<void> showReviewsSheet(BuildContext context, MovieSession session) => showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => FractionallySizedBox(heightFactor: 0.95, child: _ReviewsSheet(session: session)),
    );

class _ReviewsSheet extends StatefulWidget {
  final MovieSession session;
  const _ReviewsSheet({required this.session});

  @override
  State<_ReviewsSheet> createState() => _ReviewsSheetState();
}

class _ReviewsSheetState extends State<_ReviewsSheet> {
  List<Map<String, dynamic>>? _reviews;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<ApiService>().get('/sessions/${widget.session.id}/reviews');
      if (mounted) setState(() => _reviews = [for (final x in (r['reviews'] as List? ?? [])) Map<String, dynamic>.from(x)]);
    } catch (_) {
      if (mounted) setState(() => _reviews = []);
    }
  }

  Future<void> _editCaptions(Map<String, dynamic> r) async {
    final c = TextEditingController(text: captionText(r['captions'] as String?));
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text((r['captions'] ?? '').toString().isEmpty ? 'Add Captions' : 'Edit Captions'),
        content: TextField(controller: c, maxLines: 6, maxLength: 4000, decoration: InputDecoration(labelText: tr('What you say in the video'))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save Captions')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await context.read<ApiService>().put('/sessions/${widget.session.id}/reviews/${r['id']}/captions', {'captions': c.text});
      await _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = context.read<AuthService>().user?.id;
    final list = _reviews;
    return Scaffold(
      appBar: AppBar(title: const Text('Video Reviews'), automaticallyImplyLeading: false, actions: [IconButton(tooltip: tr('Close'), icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context))]),
      body: list == null
          ? const Center(child: CircularProgressIndicator())
          : list.isEmpty
              ? Center(child: Text('No video reviews yet.', style: TextStyle(color: AppColors.text2)))
              : ListView.separated(
                  padding: const EdgeInsets.all(AppSpace.lg),
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const SizedBox(height: AppSpace.xl),
                  itemBuilder: (_, i) {
                    final r = list[i];
                    final mine = r['user_id'] == me;
                    final name = mine ? 'You' : '${r['username']}';
                    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Center(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 320),
                          child: VideoPlayerWidget(
                            videoUrl: ApiService.mediaUrl('${r['video_url']}'),
                            captions: r['captions'] as String?,
                            label: tr("$name's video review"),
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpace.sm),
                      Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(name, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800)),
                            Text(
                              r['captions_status'] == 'pending'
                                  ? 'Captions on the way'
                                  : (r['captions'] ?? '').toString().isEmpty
                                      ? 'No captions'
                                      : 'Captions on',
                              style: TextStyle(color: AppColors.text3, fontSize: 12),
                            ),
                          ]),
                        ),
                        if (mine) TextButton(onPressed: () => _editCaptions(r), child: Text((r['captions'] ?? '').toString().isEmpty ? 'Add Captions' : 'Edit Captions')),
                        IconButton(
                          tooltip: tr('More options'),
                          icon: const Icon(Icons.more_horiz),
                          onPressed: () => showPostActions(
                            context,
                            kind: 'review',
                            id: r['id'] as int,
                            authorId: r['user_id'] as int,
                            authorName: '${r['username']}',
                            isLeader: widget.session.isLeader,
                            onRemove: () async {
                              await context.read<ApiService>().delete('/sessions/${widget.session.id}/reviews/${r['id']}');
                              await _load();
                            },
                            onChanged: _load,
                          ),
                        ),
                      ]),
                    ]);
                  },
                ),
    );
  }
}

/// The words of a WebVTT file without its timings, for editing as plain text
String captionText(String? vtt) {
  if (vtt == null) return '';
  return vtt
      .split('\n')
      .where((l) => l.trim().isNotEmpty && !l.startsWith('WEBVTT') && !l.contains('-->') && int.tryParse(l.trim()) == null)
      .join('\n');
}

/// Add or fix the captions on your own video review. Returns true when saved.
Future<bool> editReviewCaptions(BuildContext context, int sessionId, int reviewId, String? current) async {
  final c = TextEditingController(text: captionText(current));
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text((current ?? '').isEmpty ? 'Add Captions' : 'Edit Captions'),
      content: TextField(controller: c, maxLines: 6, maxLength: 4000, decoration: InputDecoration(labelText: tr('What you say in the video'))),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save Captions')),
      ],
    ),
  );
  if (ok != true || !context.mounted) return false;
  try {
    await context.read<ApiService>().put('/sessions/$sessionId/reviews/$reviewId/captions', {'captions': c.text});
    return true;
  } on ApiException catch (e) {
    if (context.mounted) showMessage(context, e.message);
    return false;
  }
}
