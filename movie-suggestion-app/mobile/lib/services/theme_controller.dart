import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../i18n/i18n.dart';
import '../theme/app_theme.dart';

/// Keeps the theme picked in Settings, on this device. The website keeps its
/// own pick with the same ids.
class ThemeController extends ChangeNotifier {
  ThemeController(this._prefs) : _palette = ReelPalette.byKey(_prefs.getString(storageKey)) {
    AppColors.current = _palette;
    ReelPalette.easyFont = _prefs.getBool(easyFontKey) ?? false;
  }

  static const storageKey = 'reel-theme';
  static const easyFontKey = 'reel-easy-font';
  static const languageKey = 'reel-language';

  bool get easyFont => ReelPalette.easyFont;

  Future<void> setEasyFont(bool on) async {
    ReelPalette.easyFont = on;
    notifyListeners();
    await _prefs.setBool(easyFontKey, on);
  }

  /// 'auto' follows the phone's language; 'en' or 'es' picks one
  String get language => _prefs.getString(languageKey) ?? 'auto';

  Future<void> setLanguage(String id) async {
    await _prefs.setString(languageKey, id);
    await I18n.load(id);
    notifyListeners();
  }

  final SharedPreferences _prefs;
  ReelPalette _palette;

  ReelPalette get palette => _palette;

  Future<void> select(ReelPalette palette) async {
    if (palette.id == _palette.id) return;
    _palette = palette;
    AppColors.current = palette;
    notifyListeners();
    await _prefs.setString(storageKey, palette.key);
  }

  /// Screens read AppColors directly, so after a change every widget is
  /// asked to build again, not only the ones that read the Theme.
  static void rebuildAll(BuildContext context) {
    void mark(Element e) {
      e.markNeedsBuild();
      e.visitChildren(mark);
    }

    (context as Element).visitChildren(mark);
  }
}
