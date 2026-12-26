// Spanish for the phone app. English stays the source text in the screens; every
// piece of text goes through tr() on its way to the screen, which swaps it for its
// Spanish version from assets/i18n/es.json. The website uses the same file.
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/services.dart' show rootBundle;

class I18n {
  /// 'en' or 'es'
  static String lang = 'en';
  static Map<String, String> _strings = {};
  static List<(RegExp, String)> _patterns = [];

  /// The language to use for a saved choice ('auto', 'en' or 'es').
  static String resolve(String choice) {
    if (choice == 'en' || choice == 'es') return choice;
    final device = ui.PlatformDispatcher.instance.locale.languageCode;
    return device == 'es' ? 'es' : 'en';
  }

  static Future<void> load(String choice) async {
    lang = resolve(choice);
    if (lang != 'es') return;
    if (_strings.isNotEmpty) return;
    try {
      useDictionary(json.decode(await rootBundle.loadString('assets/i18n/es.json')) as Map<String, dynamic>);
    } catch (_) {
      lang = 'en';
    }
  }

  /// Turns "You suggested {1}." into a pattern that matches the finished sentence.
  static RegExp patternFor(String template) {
    final parts = template.split(RegExp(r'\{\d+\}'));
    return RegExp('^${parts.map(RegExp.escape).join('(.+?)')}\$', dotAll: true);
  }

  static void useDictionary(Map<String, dynamic> d) {
    _strings = (d['strings'] as Map).map((k, v) => MapEntry('$k', '$v'));
    _patterns = [
      for (final e in (d['patterns'] as Map).entries)
        if (RegExp(r'\{\d+\}').hasMatch('${e.key}')) (patternFor('${e.key}'), '${e.value}'),
    ];
    // Longest fixed wording first, so "You suggested {1}. Waiting…" wins over "You suggested {1}"
    int fixed(RegExp r) => r.pattern.replaceAll('(.+?)', '').length;
    _patterns.sort((a, b) => fixed(b.$1).compareTo(fixed(a.$1)));
  }

  static String translate(String text) {
    if (lang != 'es' || text.isEmpty) return text;
    final core = text.trim();
    if (core.isEmpty) return text;
    var out = _strings[core];
    if (out == null) {
      for (final (re, value) in _patterns) {
        final m = re.firstMatch(core);
        if (m == null) continue;
        // Names and titles stay as they are; words we know, like a watch mode, are swapped too
        out = value.replaceAllMapped(RegExp(r'\{(\d+)\}'), (x) {
          final i = int.parse(x.group(1)!);
          final v = i <= m.groupCount ? m.group(i) ?? '' : '';
          return _strings[v.trim()] ?? v;
        });
        break;
      }
    }
    if (out == null) return text;
    return text.replaceFirst(core, out);
  }
}

/// One piece of text in the app's language.
String tr(String text) => I18n.translate(text);
