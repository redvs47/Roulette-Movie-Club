import 'dart:ui' as ui;

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:flutter/rendering.dart';
import 'package:share_plus/share_plus.dart';

import '../theme/app_theme.dart';
import 'common.dart';

/// The data for a club card after a movie night
class NightCardData {
  final String club;
  final String title;
  final String? year;
  final String? posterPath;
  final DateTime? date;
  final String? pickedBy;
  final double? average;
  final List<(String, int, String?)> ratings; // name, stars, review

  NightCardData({required this.club, required this.title, this.year, this.posterPath, this.date, this.pickedBy, this.average, this.ratings = const []});
}

/// The data for a member's Year in Review card
class YearCardData {
  final String name;
  final int year;
  final int watched;
  final double? average;
  final int picks;
  final List<(String, String?, int)> top; // title, poster, stars
  final String? genre;
  final String? director;
  final (String, String?, String?)? favorite; // title, poster, year

  YearCardData({required this.name, required this.year, required this.watched, this.average, required this.picks, this.top = const [], this.genre, this.director, this.favorite});
}

const _months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/// Shows the card, and shares it as a picture (1080 by 1920) from the preview
Future<void> showShareCard(BuildContext context, {required Widget card, required String fileName, required String title}) {
  final key = GlobalKey();
  return showDialog(
    context: context,
    builder: (ctx) {
      var busy = false;
      return StatefulBuilder(builder: (ctx, setState) {
        Future<void> share() async {
          setState(() => busy = true);
          try {
            final boundary = key.currentContext!.findRenderObject() as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 3);
            final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
            if (bytes == null) return;
            await SharePlus.instance.share(ShareParams(
              files: [XFile.fromData(bytes.buffer.asUint8List(), mimeType: 'image/png', name: fileName)],
              fileNameOverrides: [fileName],
              subject: title,
            ));
          } finally {
            if (ctx.mounted) setState(() => busy = false);
          }
        }

        return Dialog(
          insetPadding: const EdgeInsets.all(AppSpace.lg),
          child: Padding(
            padding: const EdgeInsets.all(AppSpace.md),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Flexible(
                child: FittedBox(
                  child: RepaintBoundary(key: key, child: SizedBox(width: 360, height: 640, child: card)),
                ),
              ),
              const SizedBox(height: AppSpace.md),
              Row(children: [
                Expanded(child: OutlinedButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))),
                const SizedBox(width: AppSpace.sm),
                Expanded(child: ElevatedButton(onPressed: busy ? null : share, child: Text(busy ? 'Making…' : 'Share'))),
              ]),
            ]),
          ),
        );
      });
    },
  );
}

class _Eyebrow extends StatelessWidget {
  final String text;
  final Color color;
  const _Eyebrow(this.text, this.color);
  @override
  Widget build(BuildContext context) =>
      Text(text.toUpperCase(), style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 2));
}

class _Footer extends StatelessWidget {
  final ReelPalette p;
  const _Footer(this.p);
  @override
  Widget build(BuildContext context) => Center(
        child: Text(p.headline('Reel Society'), style: TextStyle(fontFamily: p.displayFont, fontWeight: FontWeight.w900, fontSize: 16, color: p.text2)),
      );
}

/// Club card in the Ticket Stubs design
class StubCard extends StatelessWidget {
  final NightCardData night;
  const StubCard(this.night, {super.key});

  @override
  Widget build(BuildContext context) {
    final p = AppColors.current;
    final d = night.date;
    return Container(
      color: p.bg,
      padding: const EdgeInsets.fromLTRB(22, 28, 22, 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        _Eyebrow('${night.club} watched', p.highlight),
        const SizedBox(height: 14),
        Container(
          decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(14), border: Border.all(color: p.border)),
          padding: const EdgeInsets.all(14),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Column(children: [
              Text(d == null ? '' : _months[d.month - 1], style: TextStyle(color: p.text2, fontSize: 11, fontWeight: FontWeight.w800)),
              Text(d == null ? '–' : d.day.toString().padLeft(2, '0'), style: TextStyle(fontFamily: p.displayFont, fontSize: 34, fontWeight: FontWeight.w900, color: p.text)),
            ]),
            const SizedBox(width: 12),
            Poster(path: night.posterPath, title: night.title, width: 86, size: 'w342'),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(p.headline(night.title), maxLines: 3, overflow: TextOverflow.ellipsis, style: p.displayStyle(24)),
                if (night.year != null) Text(night.year!, style: TextStyle(color: p.text2, fontSize: 12)),
                const SizedBox(height: 8),
                if (night.average != null) Text('★ ${night.average}', style: TextStyle(color: p.highlight, fontSize: 20, fontWeight: FontWeight.w900)),
                if (night.pickedBy != null) Text("${night.pickedBy}'s pick", style: TextStyle(color: p.text2, fontSize: 12)),
              ]),
            ),
          ]),
        ),
        const SizedBox(height: 16),
        Expanded(child: _Ratings(night: night, p: p)),
        _Footer(p),
      ]),
    );
  }
}

/// Club card in the Poster design
class PosterCard extends StatelessWidget {
  final NightCardData night;
  const PosterCard(this.night, {super.key});

  @override
  Widget build(BuildContext context) {
    final p = AppColors.current;
    return Container(
      color: p.bg,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SizedBox(
          height: 330,
          child: Stack(fit: StackFit.expand, children: [
            Poster(path: night.posterPath, title: night.title, width: 360, size: 'w780'),
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, p.bg], stops: const [0.45, 1]),
              ),
            ),
            Positioned(
              left: 22,
              right: 22,
              bottom: 10,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _Eyebrow('${night.club} watched', p.highlight),
                const SizedBox(height: 6),
                Text(p.headline(night.title), maxLines: 2, overflow: TextOverflow.ellipsis, style: p.displayStyle(32)),
              ]),
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 22),
          child: Row(children: [
            if (night.average != null) Text('★ ${night.average}', style: TextStyle(color: p.highlight, fontSize: 22, fontWeight: FontWeight.w900)),
            const SizedBox(width: 10),
            Text('${night.ratings.length} ${night.ratings.length == 1 ? 'rating' : 'ratings'}', style: TextStyle(color: p.text2)),
          ]),
        ),
        const SizedBox(height: 10),
        Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 22), child: _Ratings(night: night, p: p))),
        Padding(padding: const EdgeInsets.only(bottom: 18), child: _Footer(p)),
      ]),
    );
  }
}

class _Ratings extends StatelessWidget {
  final NightCardData night;
  final ReelPalette p;
  const _Ratings({required this.night, required this.p});

  @override
  Widget build(BuildContext context) {
    final list = night.ratings.take(4).toList();
    if (list.isEmpty) return Text('Ratings show up here once the club rates it.', style: TextStyle(color: p.text2));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      for (final r in list)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(r.$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: p.text, fontWeight: FontWeight.w800))),
              Text('★' * r.$2, style: TextStyle(color: p.highlight)),
            ]),
            if ((r.$3 ?? '').isNotEmpty)
              Text('“${r.$3}”', maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: p.text2, fontSize: 12, fontStyle: FontStyle.italic)),
          ]),
        ),
    ]);
  }
}

/// A member's Year in Review card, in their own theme
class YearCard extends StatelessWidget {
  final YearCardData data;
  const YearCard(this.data, {super.key});

  @override
  Widget build(BuildContext context) {
    final p = AppColors.current;
    final y = data;
    Widget tile(String n, String label) => Expanded(
          child: Container(
            padding: const EdgeInsets.all(10),
            decoration: p.isMarquee
                ? BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(10), border: Border.all(color: p.border))
                : BoxDecoration(border: Border(top: BorderSide(color: p.text, width: 1.5))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(n, style: p.displayStyle(30)),
              Text(label, style: TextStyle(color: p.text2, fontSize: 10)),
            ]),
          ),
        );
    return Container(
      color: p.bg,
      padding: const EdgeInsets.fromLTRB(22, 30, 22, 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        _Eyebrow("${y.name}'s Year in Review", p.highlight),
        Text('${y.year}', style: p.displayStyle(p.isMarquee ? 78 : 68)),
        const SizedBox(height: 8),
        Row(children: [
          tile('${y.watched}', 'Movies watched'),
          const SizedBox(width: 8),
          tile(y.average?.toString() ?? '–', 'Average rating'),
          const SizedBox(width: 8),
          tile('${y.picks}', 'Picks on the wheel'),
        ]),
        const SizedBox(height: 18),
        _Eyebrow('Top Rated', p.text2),
        const SizedBox(height: 8),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (var i = 0; i < 3; i++) ...[
            if (i > 0) const SizedBox(width: 10),
            Expanded(
              child: i < y.top.length
                  ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Poster(path: y.top[i].$2, title: y.top[i].$1, width: 96, size: 'w342'),
                      const SizedBox(height: 4),
                      Text(y.top[i].$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: p.text, fontWeight: FontWeight.w700, fontSize: 11)),
                      Text('★ ${y.top[i].$3}', style: TextStyle(color: p.highlight, fontWeight: FontWeight.w800, fontSize: 11)),
                    ])
                  : const SizedBox.shrink(),
            ),
          ],
        ]),
        const SizedBox(height: 16),
        Row(children: [
          if (y.genre != null)
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [_Eyebrow('Favorite Genre', p.text2), Text(p.headline(y.genre!), style: p.displayStyle(22))])),
          if (y.director != null)
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [_Eyebrow('Top Director', p.text2), Text(p.headline(y.director!), maxLines: 1, overflow: TextOverflow.ellipsis, style: p.displayStyle(22))])),
        ]),
        const Spacer(),
        if (y.favorite != null)
          Row(children: [
            Poster(path: y.favorite!.$2, title: y.favorite!.$1, width: 40, size: 'w185'),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _Eyebrow('Favorite Movie of All Time', p.text2),
                Text(p.headline('${y.favorite!.$1}${y.favorite!.$3 != null ? ' (${y.favorite!.$3})' : ''}'), maxLines: 1, overflow: TextOverflow.ellipsis, style: p.displayStyle(20)),
              ]),
            ),
          ]),
        const SizedBox(height: 14),
        _Footer(p),
      ]),
    );
  }
}

/// The Year in Review card can be shared in December (this year) and January (last year)
int? yearCardYear([DateTime? now]) {
  final d = now ?? DateTime.now();
  if (d.month == 12) return d.year;
  if (d.month == 1) return d.year - 1;
  return null;
}
