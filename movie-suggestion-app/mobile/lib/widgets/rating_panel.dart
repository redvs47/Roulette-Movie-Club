import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';
import 'stars.dart';

const reviewMax = 2000;

/// Rate the picked movie with stars and a written review, and read everyone's
class RatingPanel extends StatefulWidget {
  final int sessionId;
  final int? myUserId;

  const RatingPanel({super.key, required this.sessionId, this.myUserId});

  @override
  State<RatingPanel> createState() => _RatingPanelState();
}

class _RatingPanelState extends State<RatingPanel> {
  RatingsResult? _data;
  int _stars = 0;
  final _review = TextEditingController();
  bool _editing = false;
  bool _saving = false;
  String? _error;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _review.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = await _api.getRatings(widget.sessionId);
      if (!mounted) return;
      setState(() {
        _data = d;
        if (d.myStars != null) {
          _stars = d.myStars!;
          _review.text = d.myReview ?? '';
        }
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await _api.saveRating(widget.sessionId, _stars, _review.text);
      _editing = false;
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    if (d == null) return _error == null ? const SizedBox.shrink() : ErrorBanner(_error!, onRetry: _load);
    final showForm = d.myStars == null || _editing;
    final others = d.ratings.where((r) => r.userId != widget.myUserId).toList();
    return SectionCard(
      title: 'Rate This Movie',
      subtitle: d.count == 0 ? null : '${d.average} average from ${d.count} ${d.count == 1 ? 'rating' : 'ratings'}',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (_error != null) ...[ErrorBanner(_error!), const SizedBox(height: AppSpace.md)],
        if (showForm) ...[
          StarInput(value: _stars, onChanged: (v) => setState(() => _stars = v)),
          const SizedBox(height: AppSpace.md),
          TextField(
            controller: _review,
            maxLength: reviewMax,
            minLines: 3,
            maxLines: 8,
            decoration:
                InputDecoration(labelText: tr('Your Review'), hintText: tr('What did you think? A line is plenty.')),
          ),
          Row(children: [
            Expanded(
              child: ElevatedButton(
                onPressed: _stars == 0 || _saving ? null : _save,
                child: Text(_saving ? 'Saving…' : 'Save Rating'),
              ),
            ),
            if (_editing) ...[
              const SizedBox(width: AppSpace.sm),
              TextButton(onPressed: () => setState(() => _editing = false), child: const Text('Cancel')),
            ],
          ]),
        ] else ...[
          Row(children: [
            Text('You', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700)),
            const SizedBox(width: AppSpace.sm),
            StarRow(d.myStars!, size: 18),
            const Spacer(),
            TextButton(onPressed: () => setState(() => _editing = true), child: const Text('Edit')),
          ]),
          if ((d.myReview ?? '').isNotEmpty) Text(d.myReview!, style: TextStyle(color: AppColors.text)),
        ],
        if (d.locked && d.count > 0) ...[
          const SizedBox(height: AppSpace.md),
          Text("Mark it as watched to read everyone's reviews.", style: TextStyle(color: AppColors.text2)),
        ],
        if (!d.locked)
          for (final r in others) ...[
            Divider(color: AppColors.border, height: AppSpace.xl),
            Row(children: [
              Text(r.username, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700)),
              const SizedBox(width: AppSpace.sm),
              StarRow(r.stars),
            ]),
            if ((r.review ?? '').isNotEmpty) ...[
              const SizedBox(height: AppSpace.xs),
              Text(r.review!, style: TextStyle(color: AppColors.text)),
            ],
          ],
      ]),
    );
  }
}
