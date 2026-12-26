import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../models/models.dart';
import '../screens/profile_screen.dart' show confirmDialog;
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';
import 'share_cards.dart';

const _guesses = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];

String _num(num v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();

/// Predict the Score: guess the club's average before you watch
class PredictScoreCard extends StatefulWidget {
  final MovieSession session;
  const PredictScoreCard({super.key, required this.session});

  @override
  State<PredictScoreCard> createState() => _PredictScoreCardState();
}

class _PredictScoreCardState extends State<PredictScoreCard> {
  Map<String, dynamic>? _p;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(PredictScoreCard old) {
    super.didUpdateWidget(old);
    if (old.session.status != widget.session.status || old.session.me.hasWatched != widget.session.me.hasWatched) _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<ApiService>().get('/sessions/${widget.session.id}/predictions');
      if (mounted) setState(() => _p = Map<String, dynamic>.from(r));
    } catch (_) {}
  }

  Future<void> _guess(double g) async {
    try {
      await context.read<ApiService>().put('/sessions/${widget.session.id}/prediction', {'guess': g});
      await _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = _p;
    if (p == null || (p['can_guess'] != true && p['mine'] == null && p['revealed'] != true)) return const SizedBox.shrink();
    final sub = TextStyle(color: AppColors.text2, fontSize: 13);
    final mine = (p['mine'] as num?)?.toDouble();
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpace.lg),
      child: SectionCard(
        title: 'Predict the Score',
        child: p['revealed'] == true
            ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('The club gave it ${p['average']} stars.', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700)),
                const SizedBox(height: AppSpace.sm),
                if ((p['results'] as List).isEmpty) Text('Nobody made a guess this time.', style: sub),
                for (final r in p['results'] as List)
                  Text('${r['username']} guessed ${_num(r['guess'] as num)}, off by ${r['off_by']}${r['winner'] == true ? ' · Closest guess' : ''}',
                      style: TextStyle(color: r['winner'] == true ? AppColors.highlight : AppColors.text, fontWeight: r['winner'] == true ? FontWeight.w800 : FontWeight.w400)),
              ])
            : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                  p['can_guess'] == true
                      ? 'Before you watch, guess how many stars the club will give it on average. The closest guess wins bragging rights.'
                      : 'Your guess is in. Results show once everyone has rated it.',
                  style: sub,
                ),
                if (p['can_guess'] == true) ...[
                  const SizedBox(height: AppSpace.sm),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final g in _guesses)
                      ChoiceChip(
                        label: Text('★ ${_num(g)}'),
                        selected: mine == g,
                        onSelected: (_) => _guess(g),
                        tooltip: tr('${_num(g)} stars'),
                      ),
                  ]),
                ],
                if (mine != null) ...[
                  const SizedBox(height: AppSpace.sm),
                  Text('You guessed ${_num(mine)}. ${p['guesses']} ${p['guesses'] == 1 ? 'guess' : 'guesses'} so far.', style: sub),
                ],
              ]),
      ),
    );
  }
}

/// Press Play Together: a shared 3-2-1 so everyone starts the movie at once
class PlayTogetherCard extends StatefulWidget {
  final MovieSession session;
  const PlayTogetherCard({super.key, required this.session});

  @override
  State<PlayTogetherCard> createState() => _PlayTogetherCardState();
}

class _PlayTogetherCardState extends State<PlayTogetherCard> {
  DateTime? _at;
  String? _by;
  Duration _offset = Duration.zero;
  Timer? _poll;
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    _load();
    _poll = Timer.periodic(const Duration(seconds: 3), (_) => _load());
    _tick = Timer.periodic(const Duration(milliseconds: 250), (_) {
      if (mounted && _at != null) setState(() {});
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    _tick?.cancel();
    super.dispose();
  }

  void _apply(dynamic r) {
    final serverNow = DateTime.tryParse('${r['server_now']}');
    if (serverNow != null) _offset = serverNow.difference(DateTime.now().toUtc());
    _at = r['play_at'] == null ? null : DateTime.tryParse('${r['play_at']}');
    _by = r['started_by'] as String?;
  }

  Future<void> _load() async {
    try {
      final r = await context.read<ApiService>().get('/sessions/${widget.session.id}/play-together');
      if (mounted) setState(() => _apply(r));
    } catch (_) {}
  }

  Future<void> _start() async {
    try {
      final r = await context.read<ApiService>().post('/sessions/${widget.session.id}/play-together');
      if (mounted) setState(() => _apply(r));
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final at = _at;
    final now = DateTime.now().toUtc().add(_offset);
    final left = at == null ? null : (at.difference(now).inMilliseconds / 1000).ceil();
    final counting = left != null && left > 0;
    final go = left != null && left <= 0 && left > -15;
    final reduce = MediaQuery.of(context).disableAnimations;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpace.lg),
      child: SectionCard(
        title: 'Press Play Together',
        child: Column(children: [
          if (counting) ...[
            Semantics(
              liveRegion: true,
              label: '$left',
              child: AnimatedSwitcher(
                duration: reduce ? Duration.zero : const Duration(milliseconds: 200),
                child: Text('$left', key: ValueKey(left), style: AppColors.current.displayStyle(96).copyWith(color: AppColors.highlight)),
              ),
            ),
            Text('${_by != null ? '$_by started the countdown. ' : ''}Get your movie ready and press play at zero.',
                textAlign: TextAlign.center, style: TextStyle(color: AppColors.text2)),
          ] else if (go)
            Semantics(liveRegion: true, child: Text(AppColors.current.headline('Press Play!'), style: AppColors.current.displayStyle(48).copyWith(color: AppColors.highlight)))
          else ...[
            Text("When everyone's ready, start a countdown. Everyone in the club sees the same 10 seconds, so you all start at once.",
                style: TextStyle(color: AppColors.text2)),
            const SizedBox(height: AppSpace.sm),
            ElevatedButton(onPressed: _start, child: const Text('Start the Countdown')),
          ],
        ]),
      ),
    );
  }
}

/// Guest Pass: the leader invites a friend to this one movie night
class GuestPassCard extends StatefulWidget {
  final MovieSession session;
  const GuestPassCard({super.key, required this.session});

  @override
  State<GuestPassCard> createState() => _GuestPassCardState();
}

class _GuestPassCardState extends State<GuestPassCard> {
  List<dynamic> _guests = const [];
  String? _url;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<ApiService>().get('/sessions/${widget.session.id}/guests');
      if (mounted) setState(() => _guests = r as List);
    } catch (_) {}
  }

  Future<void> _make() async {
    try {
      final r = await context.read<ApiService>().post('/sessions/${widget.session.id}/guest-pass');
      if (mounted) setState(() => _url = r['url'] as String);
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpace.lg),
      child: SectionCard(
        title: 'Guest Pass',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Invite a friend to just this movie night. They can watch, review and join the discussion, without joining the club. Each pass works once, for 14 days.',
              style: TextStyle(color: AppColors.text2, fontSize: 13)),
          for (final g in _guests)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${g['username']}'),
              trailing: TextButton(
                onPressed: () async {
                  await context.read<ApiService>().delete('/sessions/${widget.session.id}/guests/${g['user_id']}');
                  _load();
                },
                child: const Text('Remove'),
              ),
            ),
          const SizedBox(height: AppSpace.sm),
          if (_url == null)
            OutlinedButton(onPressed: _make, child: const Text('Make a Guest Pass'))
          else
            Center(
              child: Column(children: [
                Container(
                  color: Colors.white,
                  padding: const EdgeInsets.all(8),
                  child: QrImageView(data: _url!, size: 170, semanticsLabel: 'QR code for the guest pass'),
                ),
                const SizedBox(height: AppSpace.sm),
                SelectableText(_url!, style: TextStyle(color: AppColors.text2, fontSize: 12)),
                const SizedBox(height: AppSpace.sm),
                Row(children: [
                  Expanded(child: OutlinedButton(onPressed: () => setState(() => _url = null), child: const Text('Done'))),
                  const SizedBox(width: AppSpace.sm),
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () => SharePlus.instance.share(ShareParams(text: tr('Join our movie night on Reel Society: $_url'), subject: tr('Movie night guest pass'))),
                      child: const Text('Share the Pass'),
                    ),
                  ),
                ]),
              ]),
            ),
        ]),
      ),
    );
  }
}

/// After a movie night is watched, the club can share a card in its own design
class ShareNightButton extends StatelessWidget {
  final MovieSession session;
  const ShareNightButton({super.key, required this.session});

  Future<void> _make(BuildContext context) async {
    final api = context.read<ApiService>();
    try {
      final r = await api.get('/sessions/${session.id}/ratings');
      final locked = r['locked'] == true;
      final ratings = locked
          ? <(String, int, String?)>[]
          : [for (final x in r['ratings'] as List) ('${x['username']}', (x['stars'] as num).toInt(), x['review'] as String?)];
      final night = NightCardData(
        club: session.groupName,
        title: session.selectedMovieTitle ?? '',
        year: session.releaseYear,
        posterPath: session.posterPath,
        date: session.scheduledWatchTime ?? session.deadlineDate,
        pickedBy: session.pickedBy,
        average: (r['average'] as num?)?.toDouble(),
        ratings: ratings,
      );
      if (!context.mounted) return;
      await showShareCard(
        context,
        fileName: 'reel-society-movie-night.png',
        title: '${session.groupName} watched ${session.selectedMovieTitle}',
        card: session.clubLayout == 'stubs' ? StubCard(night) : PosterCard(night),
      );
    } on ApiException catch (e) {
      if (context.mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpace.lg),
      child: SectionCard(
        title: 'Share the Night',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text("A ${session.clubLayout == 'stubs' ? 'ticket stub' : 'poster'} card with the club's stars and reviews, in your club's design.",
              style: TextStyle(color: AppColors.text2, fontSize: 13)),
          const SizedBox(height: AppSpace.sm),
          OutlinedButton.icon(onPressed: () => _make(context), icon: const Icon(Icons.ios_share), label: const Text('Make the Club Card')),
        ]),
      ),
    );
  }
}

/// Hot Take: one quick poll per movie night, next to the discussion
class HotTakeCard extends StatefulWidget {
  final MovieSession session;
  const HotTakeCard({super.key, required this.session});

  @override
  State<HotTakeCard> createState() => _HotTakeCardState();
}

class _HotTakeCardState extends State<HotTakeCard> {
  Map<String, dynamic>? _t;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<ApiService>().get('/sessions/${widget.session.id}/hot-take');
      if (mounted) setState(() => _t = Map<String, dynamic>.from(r));
    } catch (_) {}
  }

  Future<void> _create(Map<String, dynamic> body) async {
    try {
      await context.read<ApiService>().put('/sessions/${widget.session.id}/hot-take', body);
      await _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _vote(String c) async {
    try {
      await context.read<ApiService>().post('/sessions/${widget.session.id}/hot-take/vote', {'choice': c});
      await _load();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    }
  }

  Future<void> _custom() async {
    final q = TextEditingController();
    final a = TextEditingController(text: 'Yes');
    final b = TextEditingController(text: 'No');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Ask Your Own'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: q, maxLength: 120, decoration: InputDecoration(labelText: tr('Question'), hintText: tr('Was the twist worth it?'))),
          Row(children: [
            Expanded(child: TextField(controller: a, maxLength: 30, decoration: InputDecoration(labelText: tr('First answer')))),
            const SizedBox(width: 8),
            Expanded(child: TextField(controller: b, maxLength: 30, decoration: InputDecoration(labelText: tr('Second answer')))),
          ]),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Ask')),
        ],
      ),
    );
    if (ok == true) await _create({'question': q.text, 'optionA': a.text, 'optionB': b.text});
  }

  @override
  Widget build(BuildContext context) {
    final t = _t;
    if (t == null || t['locked'] == true) return const SizedBox.shrink();
    if (t['take'] == null) {
      return SectionCard(
        title: 'Hot Take',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Ask the club one quick question about the movie.', style: TextStyle(color: AppColors.text2, fontSize: 13)),
          const SizedBox(height: AppSpace.sm),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final pr in t['presets'] as List)
              ActionChip(label: Text('${pr['question']}'), onPressed: () => _create({'question': pr['question'], 'optionA': pr['option_a'], 'optionB': pr['option_b']})),
            ActionChip(avatar: const Icon(Icons.edit, size: 16), label: const Text('Ask Your Own'), onPressed: _custom),
          ]),
        ]),
      );
    }
    final take = Map<String, dynamic>.from(t['take']);
    final results = t['results'] is Map ? Map<String, dynamic>.from(t['results']) : null;
    final total = results == null ? 0 : (results['a'] as int) + (results['b'] as int);
    int pct(String k) => total == 0 ? 0 : (((results![k] as int) / total) * 100).round();
    return SectionCard(
      title: 'Hot Take',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${take['question']}', style: AppColors.current.displayStyle(22)),
        const SizedBox(height: AppSpace.sm),
        for (final k in ['a', 'b'])
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Semantics(
              button: true,
              selected: t['mine'] == k,
              label: '${take['option_$k']}${results != null ? ', ${pct(k)} percent' : ''}',
              child: InkWell(
                onTap: () => _vote(k),
                borderRadius: BorderRadius.circular(AppRadius.md),
                child: Container(
                  constraints: const BoxConstraints(minHeight: 48),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    border: Border.all(color: t['mine'] == k ? AppColors.accent : AppColors.border, width: t['mine'] == k ? 2 : 1),
                  ),
                  child: Stack(children: [
                    if (results != null)
                      Positioned.fill(
                        child: FractionallySizedBox(
                          alignment: Alignment.centerLeft,
                          widthFactor: pct(k) / 100,
                          child: Container(decoration: BoxDecoration(color: AppColors.surface3, borderRadius: BorderRadius.circular(AppRadius.md))),
                        ),
                      ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpace.md, vertical: 12),
                      child: Row(children: [
                        Expanded(child: Text('${take['option_$k']}', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700))),
                        if (results != null) Text('${pct(k)}%', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800)),
                      ]),
                    ),
                  ]),
                ),
              ),
            ),
          ),
        Text(results == null ? 'Vote to see how the club answered.' : '$total ${total == 1 ? 'vote' : 'votes'}', style: TextStyle(color: AppColors.text2, fontSize: 13)),
      ]),
    );
  }
}

/// Report, block or remove a post, from a long press or the ··· button
Future<void> showPostActions(
  BuildContext context, {
  required String kind,
  required int id,
  required int authorId,
  required String authorName,
  required bool isLeader,
  Future<void> Function()? onRemove,
  VoidCallback? onChanged,
  (String, IconData, Future<void> Function())? ownAction,
}) async {
  final me = context.read<AuthService>().user?.id;
  final api = context.read<ApiService>();
  final mine = authorId == me;
  final canRemove = onRemove != null && (mine || isLeader);
  if (mine && !canRemove && ownAction == null) return;
  final choice = await showModalBottomSheet<String>(
    context: context,
    builder: (ctx) => SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (mine && ownAction != null) ListTile(leading: Icon(ownAction.$2), title: Text(ownAction.$1), onTap: () => Navigator.pop(ctx, 'own')),
        if (!mine) ListTile(leading: const Icon(Icons.flag_outlined), title: const Text('Report'), onTap: () => Navigator.pop(ctx, 'report')),
        if (!mine) ListTile(leading: const Icon(Icons.block), title: Text('Block $authorName'), onTap: () => Navigator.pop(ctx, 'block')),
        if (canRemove)
          ListTile(
            leading: Icon(Icons.delete_outline, color: AppColors.danger),
            title: Text('Remove', style: TextStyle(color: AppColors.danger)),
            onTap: () => Navigator.pop(ctx, 'remove'),
          ),
      ]),
    ),
  );
  if (choice == null || !context.mounted) return;
  try {
    if (choice == 'own') {
      await ownAction!.$3();
    } else if (choice == 'report') {
      final reason = TextEditingController();
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Report'),
          content: TextField(controller: reason, maxLength: 500, decoration: InputDecoration(labelText: tr('What is wrong with it? (optional)'))),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Send Report')),
          ],
        ),
      );
      if (ok != true) return;
      await api.post('/reports', {'kind': kind, 'id': id, 'reason': reason.text});
      if (context.mounted) showMessage(context, 'Reported. The club leader will take a look.');
    } else if (choice == 'block') {
      if (!context.mounted) return;
      final ok = await confirmDialog(context, "Block $authorName? You won't see their messages, reviews or ratings. You can unblock them from Privacy & Safety.", 'Block');
      if (!ok) return;
      await api.post('/me/blocks', {'userId': authorId});
      onChanged?.call();
    } else if (choice == 'remove') {
      if (!context.mounted) return;
      final ok = await confirmDialog(context, mine ? 'Remove your post?' : "Remove $authorName's post for everyone?", 'Remove', danger: true);
      if (!ok) return;
      await onRemove!();
    }
  } on ApiException catch (e) {
    if (context.mounted) showMessage(context, e.message);
  }
}
