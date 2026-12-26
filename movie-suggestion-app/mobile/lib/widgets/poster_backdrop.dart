import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import '../util/session_logic.dart';

/// The movie's poster behind a whole screen, blurred. It shows clearly at the top and
/// fades under the theme's background further down, where loose text sits. Cards on
/// top of it get a nearly solid fill (see [backdropTheme]), so their text stays as
/// readable as on a plain page.
class PosterBackdrop extends StatelessWidget {
  final String path;
  const PosterBackdrop({super.key, required this.path});

  static bool get _light => AppColors.current.brightness == Brightness.light;

  /// How much of the theme's background covers the poster, at the top and lower down
  static double get topVeil => _light ? 0.42 : 0.38;
  static double get veil => _light ? 0.9 : 0.88;

  /// Cards, the app bar and tabs over the poster get a fill so their text stays readable
  static ThemeData backdropTheme(ThemeData base) => base.copyWith(
        cardTheme: base.cardTheme.copyWith(color: AppColors.surface.withValues(alpha: 0.92)),
        appBarTheme: base.appBarTheme.copyWith(
          backgroundColor: AppColors.bg.withValues(alpha: 0.7),
          scrolledUnderElevation: 0,
          surfaceTintColor: Colors.transparent,
        ),
      );

  @override
  Widget build(BuildContext context) {
    final url = posterUrl(path, size: 'w342');
    if (url.isEmpty) return const SizedBox.shrink();
    return ExcludeSemantics(
      child: Stack(fit: StackFit.expand, children: [
        ColoredBox(color: AppColors.bg),
        ImageFiltered(
          imageFilter: ui.ImageFilter.blur(sigmaX: 14, sigmaY: 14, tileMode: TileMode.clamp),
          child: Image.network(url, fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: (_, __, ___) => const SizedBox()),
        ),
        DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [AppColors.bg.withValues(alpha: topVeil), AppColors.bg.withValues(alpha: veil), AppColors.bg.withValues(alpha: veil)],
              stops: const [0, 0.5, 1],
            ),
          ),
        ),
      ]),
    );
  }
}
