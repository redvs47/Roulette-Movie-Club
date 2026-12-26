import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:movie_suggestion_app/services/theme_controller.dart';
import 'package:movie_suggestion_app/theme/app_theme.dart';

void main() {
  test('offers the same four themes as the website, Marquee blue first', () {
    expect(ReelPalette.all.map((p) => p.key), ['marquee-blue', 'marquee-gold', 'program-light', 'program-dark']);
    expect(ReelPalette.byKey(null).key, 'marquee-blue');
    expect(ReelPalette.byKey('neon').key, 'marquee-blue');
    expect(ReelPalette.byKey('program-light').brightness, Brightness.light);
  });

  test('Marquee sets headlines in capitals and Program does not', () {
    expect(ReelPalette.marqueeGold.headline('Movie night'), 'MOVIE NIGHT');
    expect(ReelPalette.programDark.headline('Movie night'), 'Movie night');
  });

  test('the picked theme is kept and becomes the current colors', () async {
    SharedPreferences.setMockInitialValues({'reel-theme': 'program-dark'});
    final prefs = await SharedPreferences.getInstance();
    final themes = ThemeController(prefs);
    expect(themes.palette.key, 'program-dark');
    expect(AppColors.bg, ReelPalette.programDark.bg);

    var notified = 0;
    themes.addListener(() => notified++);
    await themes.select(ReelPalette.programLight);
    expect(notified, 1);
    expect(prefs.getString(ThemeController.storageKey), 'program-light');
    expect(AppColors.text, ReelPalette.programLight.text);
    await themes.select(ReelPalette.marqueeBlue);
    expect(AppColors.current.key, 'marquee-blue');
  });

  test('every theme builds, and text on buttons is readable', () {
    double lum(Color c) {
      double ch(double v) => v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
      return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
    }

    double contrast(Color a, Color b) {
      final x = lum(a), y = lum(b);
      return (x > y ? x + 0.05 : y + 0.05) / (x > y ? y + 0.05 : x + 0.05);
    }

    for (final p in ReelPalette.all) {
      final t = AppTheme.build(p);
      expect(t.brightness, p.brightness);
      expect(contrast(p.onAccent, p.accent), greaterThanOrEqualTo(4.5), reason: '${p.key} button text');
      expect(contrast(p.text, p.bg), greaterThanOrEqualTo(7), reason: '${p.key} body text');
      expect(contrast(p.text2, p.bg), greaterThanOrEqualTo(4.5), reason: '${p.key} secondary text');
      expect(contrast(p.highlight, p.bg), greaterThanOrEqualTo(4.5), reason: '${p.key} labels');
    }
    AppTheme.build(ReelPalette.fallback);
  });
}

