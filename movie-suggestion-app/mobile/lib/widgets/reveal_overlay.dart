import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/api_service.dart';

import '../models/models.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import 'common.dart';

/// Full-screen spin: posters cycle fast, slow down and land on the pick
class RevealOverlay extends StatefulWidget {
  final PickResult result;

  const RevealOverlay({super.key, required this.result});

  static Future<void> show(BuildContext context, PickResult result) => Navigator.of(context).push(PageRouteBuilder(
        opaque: false,
        barrierDismissible: false,
        pageBuilder: (_, __, ___) => RevealOverlay(result: result),
        transitionsBuilder: (_, anim, __, child) => FadeTransition(opacity: anim, child: child),
      ));

  @override
  State<RevealOverlay> createState() => _RevealOverlayState();
}

class _RevealOverlayState extends State<RevealOverlay> with TickerProviderStateMixin {
  late final List<Suggestion> _sequence;
  late final AnimationController _land;
  late final AnimationController _glow;
  Timer? _timer;
  int _index = 0;
  bool _landed = false;

  @override
  void initState() {
    super.initState();
    _sequence = revealSequence(widget.result.candidates, widget.result.selected.id);
    _land = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));
    _glow = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final reduceMotion = MediaQuery.of(context).disableAnimations;
      if (reduceMotion || _sequence.length <= 1) {
        _finish();
      } else {
        _step(0);
      }
    });
  }

  void _step(int i) {
    if (i >= _sequence.length - 1) {
      _finish();
      return;
    }
    final progress = i / _sequence.length;
    final delay = 60 + (math.pow(progress, 3) * 520).round();
    _timer = Timer(Duration(milliseconds: delay), () {
      if (!mounted) return;
      setState(() => _index = i + 1);
      _step(i + 1);
    });
  }

  String? _trailer;

  // The trailer link is fetched as soon as the wheel lands, so the button is ready
  Future<void> _loadTrailer() async {
    final pick = widget.result.selected;
    final query = '${pick.movieTitle} ${pick.releaseYear ?? ''}'.trim();
    String? url;
    if (pick.tmdbId != null) {
      try {
        final r = await context.read<ApiService>().get('/tmdb/movie/${pick.tmdbId}/trailer', {'title': query});
        url = r is Map ? r['url'] as String? : null;
      } catch (_) {}
    }
    url ??= 'https://www.youtube.com/results?search_query=${Uri.encodeQueryComponent('$query trailer')}';
    if (mounted && RegExp(r'^https://(www\.)?youtube\.com/').hasMatch(url)) setState(() => _trailer = url);
  }

  void _finish() {
    if (!mounted) return;
    setState(() {
      _index = _sequence.isEmpty ? 0 : _sequence.length - 1;
      _landed = true;
    });
    _loadTrailer();
    // With Reduce Motion on, the movie appears in place, with no pulsing glow
    if (MediaQuery.of(context).disableAnimations) {
      _land.value = 1;
      _glow.value = 0.5;
    } else {
      _land.forward();
      _glow.repeat();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _land.dispose();
    _glow.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final current = _sequence.isEmpty ? widget.result.selected : _sequence[_index];
    final pick = widget.result.selected;
    final width = math.min(280.0, MediaQuery.of(context).size.width * 0.66);

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Container(
        decoration: const BoxDecoration(
          gradient: RadialGradient(colors: [Color(0x40027AC3), Color(0xF5000000)], stops: [0, 0.7]),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpace.xl),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(_landed ? "TONIGHT'S PICK" : 'SPINNING…',
                      style: TextStyle(color: AppColors.text2, fontWeight: FontWeight.w800, letterSpacing: 1.6, fontSize: 12)),
                  const SizedBox(height: AppSpace.xl),
                  SizedBox(
                    width: width,
                    child: Stack(
                      clipBehavior: Clip.none,
                      alignment: Alignment.center,
                      children: [
                        if (_landed)
                          Positioned.fill(
                            child: RotationTransition(
                              turns: _glow,
                              child: Transform.scale(
                                scale: 1.5,
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    gradient: SweepGradient(colors: [Colors.transparent, AppColors.accentGlow, Colors.transparent], stops: const [0, 0.15, 0.3]),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        AnimatedBuilder(
                          animation: _land,
                          builder: (_, child) {
                            final v = Curves.easeOutBack.transform(_land.value);
                            final scale = _landed ? 0.9 + 0.1 * v : 1.0;
                            final angle = _landed ? (1 - v) * -0.4 : 0.0;
                            return Transform(
                              alignment: Alignment.center,
                              transform: Matrix4.identity()
                                ..setEntry(3, 2, 0.0012)
                                ..rotateY(angle)
                                ..scaleByDouble(scale, scale, 1, 1),
                              child: child,
                            );
                          },
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(AppRadius.md),
                              boxShadow: _landed ? [BoxShadow(color: AppColors.accentGlow, blurRadius: 60, spreadRadius: 4)] : const [],
                            ),
                            child: Opacity(
                              opacity: _landed ? 1 : 0.85,
                              child: Poster(key: ValueKey(_landed ? 'final' : _index), path: current.posterPath, title: current.movieTitle, size: 'w500'),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpace.xl),
                  AnimatedOpacity(
                    opacity: _landed ? 1 : 0,
                    duration: MediaQuery.of(context).disableAnimations ? Duration.zero : const Duration(milliseconds: 500),
                    child: Column(children: [
                      Text(
                        pick.releaseYear != null ? '${pick.movieTitle} (${pick.releaseYear})' : pick.movieTitle,
                        textAlign: TextAlign.center,
                        style: t.headlineSmall,
                      ),
                      const SizedBox(height: AppSpace.xs),
                      Text('Suggested by ${pick.username.isEmpty ? 'a club member' : pick.username}', style: TextStyle(color: AppColors.text2)),
                      const SizedBox(height: AppSpace.xl),
                      if (_trailer != null) ...[
                        OutlinedButton.icon(
                          onPressed: () => launchUrl(Uri.parse(_trailer!), mode: LaunchMode.externalApplication),
                          icon: const Icon(Icons.play_circle_outline),
                          label: const Text('Watch the Trailer'),
                          style: OutlinedButton.styleFrom(minimumSize: const Size(220, 52), foregroundColor: Colors.white, side: const BorderSide(color: Colors.white70)),
                        ),
                        const SizedBox(height: AppSpace.sm),
                      ],
                      ElevatedButton(
                        onPressed: _landed ? () => Navigator.pop(context) : null,
                        style: ElevatedButton.styleFrom(minimumSize: const Size(220, 56)),
                        child: const Text('See the Details'),
                      ),
                    ]),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
