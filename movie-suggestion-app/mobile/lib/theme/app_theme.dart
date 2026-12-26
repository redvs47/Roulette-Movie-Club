import 'package:flutter/material.dart';

/// Reel Society's four themes, the same as the website's
/// (frontend/src/index.css and frontend/src/lib/theme.js).
enum ReelThemeId { marqueeBlue, marqueeGold, programLight, programDark }

class ReelPalette {
  const ReelPalette({
    required this.id,
    required this.name,
    required this.note,
    required this.brightness,
    required this.bg,
    required this.surface,
    required this.surface2,
    required this.surface3,
    required this.border,
    required this.text,
    required this.text2,
    required this.text3,
    required this.accent,
    required this.accentPressed,
    required this.onAccent,
    required this.accentText,
    required this.highlight,
    required this.success,
    required this.warning,
    required this.danger,
    required this.banner,
  });

  final ReelThemeId id;
  /// What the theme is called in Settings.
  final String name;
  final String note;
  final Brightness brightness;
  final Color bg, surface, surface2, surface3, border;
  final Color text, text2, text3;

  /// Button fill, its pressed shade and the text on it.
  final Color accent, accentPressed, onAccent;

  /// Links and active states.
  final Color accentText;

  /// Small labels, the marquee lights, highlights.
  final Color highlight;
  final Color success, warning, danger;

  /// Top of the home banner when there is no poster behind it.
  final Color banner;

  bool get isMarquee => id == ReelThemeId.marqueeBlue || id == ReelThemeId.marqueeGold;

  /// Storage key, shared with the website's theme ids.
  String get key => switch (id) {
        ReelThemeId.marqueeBlue => 'marquee-blue',
        ReelThemeId.marqueeGold => 'marquee-gold',
        ReelThemeId.programLight => 'program-light',
        ReelThemeId.programDark => 'program-dark',
      };

  /// The easy-to-read font from Settings: one clear typeface everywhere
  static bool easyFont = false;

  String get displayFont => easyFont ? 'AtkinsonHyperlegible' : (isMarquee ? 'BigShouldersDisplay' : 'Fraunces');
  String get bodyFont => easyFont ? 'AtkinsonHyperlegible' : (isMarquee ? 'InstrumentSans' : 'PublicSans');
  double get buttonRadius => isMarquee ? 10 : 2;
  double get cardRadius => isMarquee ? 14 : 3;

  /// Marquee headlines are set in capitals; Program's are not.
  String headline(String s) => isMarquee && !easyFont ? s.toUpperCase() : s;
  TextStyle displayStyle(double size) =>
      TextStyle(fontFamily: displayFont, fontWeight: FontWeight.w900, fontSize: size, height: 1.05, color: text);

  static const marqueeBlue = ReelPalette(
    id: ReelThemeId.marqueeBlue, name: 'Marquee Blue', note: 'Cinema lights, tall lettering, dark',
    brightness: Brightness.dark,
    bg: Color(0xFF0B0E12), surface: Color(0xFF141A21), surface2: Color(0xFF1C242D), surface3: Color(0xFF26303B), border: Color(0xFF2A3540),
    text: Color(0xFFEEF3F8), text2: Color(0xFF9AA7B4), text3: Color(0xFF7F8C99),
    accent: Color(0xFF027AC3), accentPressed: Color(0xFF0369A8), onAccent: Color(0xFFFFFFFF),
    accentText: Color(0xFF5AB8F5), highlight: Color(0xFF5AB8F5),
    success: Color(0xFF3DD68C), warning: Color(0xFFF5B544), danger: Color(0xFFFF5A5F), banner: Color(0xFF16314D),
  );
  static const marqueeGold = ReelPalette(
    id: ReelThemeId.marqueeGold, name: 'Marquee Gold', note: 'Cinema lights, tall lettering, dark',
    brightness: Brightness.dark,
    bg: Color(0xFF100E0C), surface: Color(0xFF1B1815), surface2: Color(0xFF26221D), surface3: Color(0xFF322C25), border: Color(0xFF3A342C),
    text: Color(0xFFF4EDE3), text2: Color(0xFFA99F91), text3: Color(0xFF8C8275),
    accent: Color(0xFF027AC3), accentPressed: Color(0xFF0369A8), onAccent: Color(0xFFFFFFFF),
    accentText: Color(0xFFE6A94A), highlight: Color(0xFFE6A94A),
    success: Color(0xFF3DD68C), warning: Color(0xFFF5B544), danger: Color(0xFFFF5A5F), banner: Color(0xFF3A2A14),
  );
  static const programLight = ReelPalette(
    id: ReelThemeId.programLight, name: 'Light Mode', note: 'Serif headlines and thin lines, on cream paper',
    brightness: Brightness.light,
    bg: Color(0xFFF3EEE5), surface: Color(0xFFEBE4D8), surface2: Color(0xFFE2D9CA), surface3: Color(0xFFD6CCBB), border: Color(0xFFCFC5B4),
    text: Color(0xFF1C1A17), text2: Color(0xFF5F584D), text3: Color(0xFF6F6759),
    accent: Color(0xFF1C1A17), accentPressed: Color(0xFF3A362F), onAccent: Color(0xFFF3EEE5),
    accentText: Color(0xFF0263A3), highlight: Color(0xFFB0443B),
    success: Color(0xFF2C7A4B), warning: Color(0xFF8A5A00), danger: Color(0xFFB0443B), banner: Color(0xFFEFE7DA),
  );
  static const programDark = ReelPalette(
    id: ReelThemeId.programDark, name: 'Dark Mode', note: 'Serif headlines and thin lines, on a dark page',
    brightness: Brightness.dark,
    bg: Color(0xFF16140F), surface: Color(0xFF201D17), surface2: Color(0xFF2A261F), surface3: Color(0xFF353028), border: Color(0xFF3B362E),
    text: Color(0xFFEFE8DC), text2: Color(0xFFA69D8F), text3: Color(0xFF8F8679),
    accent: Color(0xFFEFE8DC), accentPressed: Color(0xFFFFFFFF), onAccent: Color(0xFF16140F),
    accentText: Color(0xFF74B8EE), highlight: Color(0xFFE8806F),
    success: Color(0xFF6FCF97), warning: Color(0xFFE6B450), danger: Color(0xFFE8806F), banner: Color(0xFF2A251D),
  );

  static const all = [marqueeBlue, marqueeGold, programLight, programDark];
  static const fallback = marqueeBlue;

  static ReelPalette byKey(String? key) => all.firstWhere((p) => p.key == key, orElse: () => fallback);
}

/// The colors of the theme in use. Screens read these directly; when the
/// theme changes, ThemeController rebuilds the whole app so they update.
class AppColors {
  static ReelPalette current = ReelPalette.fallback;

  static Color get bg => current.bg;
  static Color get surface => current.surface;
  static Color get surface2 => current.surface2;
  static Color get surface3 => current.surface3;
  static Color get border => current.border;

  static Color get text => current.text;
  static Color get text2 => current.text2;
  static Color get text3 => current.text3;

  static Color get accent => current.accent;
  static Color get accentPressed => current.accentPressed;
  static Color get onAccent => current.onAccent;
  static Color get accentText => current.accentText;
  static Color get highlight => current.highlight;
  static Color get accentGlow => current.highlight.withValues(alpha: 0.45);
  static Color get accentTint => current.highlight.withValues(alpha: 0.2);

  static Color get success => current.success;
  static Color get warning => current.warning;
  static Color get danger => current.danger;
  static Color get banner => current.banner;
}

class AppSpace {
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 24.0;
  static const xxl = 32.0;
  static const xxxl = 48.0;
}

class AppRadius {
  static const sm = 6.0;
  static const md = 12.0;
  static const lg = 20.0;
  static const pill = 999.0;
}

class AppTheme {
  static ThemeData dark() => build(ReelPalette.fallback);

  static ThemeData build(ReelPalette p) {
    AppColors.current = p;
    final scheme = ColorScheme.fromSeed(seedColor: p.accent, brightness: p.brightness).copyWith(
      primary: AppColors.accent,
      onPrimary: AppColors.onAccent,
      secondary: AppColors.accentText,
      onSecondary: AppColors.bg,
      surface: AppColors.surface,
      onSurface: AppColors.text,
      error: AppColors.danger,
      onError: Colors.white,
    );

    final base = ThemeData(useMaterial3: true, brightness: p.brightness, colorScheme: scheme, fontFamily: p.bodyFont);
    final text = base.textTheme.apply(bodyColor: AppColors.text, displayColor: AppColors.text);

    final pill = RoundedRectangleBorder(borderRadius: BorderRadius.circular(p.buttonRadius));
    TextStyle? display(TextStyle? s, {FontWeight weight = FontWeight.w800}) => s?.copyWith(
          fontFamily: p.displayFont,
          fontWeight: p.isMarquee ? FontWeight.w900 : FontWeight.w700,
          letterSpacing: p.isMarquee ? 0.2 : -0.4,
          height: p.isMarquee ? 1.0 : 1.1,
        );
    final buttonText = TextStyle(fontFamily: p.bodyFont, fontWeight: FontWeight.w700, fontSize: 15, letterSpacing: 0.1);

    return base.copyWith(
      scaffoldBackgroundColor: AppColors.bg,
      canvasColor: AppColors.bg,
      textTheme: text.copyWith(
        displayLarge: display(text.displayLarge),
        displayMedium: display(text.displayMedium),
        displaySmall: display(text.displaySmall),
        headlineLarge: display(text.headlineLarge),
        headlineMedium: display(text.headlineMedium),
        headlineSmall: display(text.headlineSmall),
        titleLarge: display(text.titleLarge),
        titleMedium: text.titleMedium?.copyWith(fontWeight: FontWeight.w700),
        bodyMedium: text.bodyMedium?.copyWith(color: AppColors.text),
        bodySmall: text.bodySmall?.copyWith(color: AppColors.text2),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.bg,
        foregroundColor: AppColors.text,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(fontFamily: p.displayFont, fontSize: p.isMarquee ? 24 : 21, fontWeight: p.isMarquee ? FontWeight.w900 : FontWeight.w700, color: AppColors.text),
      ),
      cardTheme: CardThemeData(
        color: p.isMarquee ? AppColors.surface : Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(p.cardRadius),
          side: BorderSide(color: AppColors.border),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.accent,
          foregroundColor: AppColors.onAccent,
          disabledBackgroundColor: AppColors.surface3,
          disabledForegroundColor: AppColors.text3,
          elevation: 0,
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.xl),
          shape: pill,
          textStyle: buttonText,
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.accent,
          foregroundColor: AppColors.onAccent,
          minimumSize: const Size(64, 48),
          shape: pill,
          textStyle: buttonText,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.text,
          side: BorderSide(color: p.isMarquee ? AppColors.text3 : AppColors.text),
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.xl),
          shape: pill,
          textStyle: buttonText,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(foregroundColor: AppColors.accentText, textStyle: buttonText),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.surface2,
        contentPadding: const EdgeInsets.symmetric(horizontal: AppSpace.lg, vertical: AppSpace.lg),
        hintStyle: TextStyle(color: AppColors.text3),
        labelStyle: TextStyle(color: AppColors.text2),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          borderSide: BorderSide(color: AppColors.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          borderSide: BorderSide(color: AppColors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          borderSide: BorderSide(color: AppColors.accentText, width: 1.5),
        ),
      ),
      chipTheme: base.chipTheme.copyWith(
        backgroundColor: AppColors.surface3,
        selectedColor: AppColors.text,
        labelStyle: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700),
        secondaryLabelStyle: TextStyle(color: AppColors.bg, fontWeight: FontWeight.w700),
        side: BorderSide.none,
        shape: pill,
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: AppColors.text,
        unselectedLabelColor: AppColors.text2,
        indicatorColor: AppColors.accent,
        labelStyle: const TextStyle(fontWeight: FontWeight.w700),
        dividerColor: AppColors.border,
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: AppColors.surface3,
        contentTextStyle: TextStyle(color: AppColors.text),
        behavior: SnackBarBehavior.floating,
      ),
      dividerTheme: DividerThemeData(color: AppColors.border, space: 1),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: AppColors.surface,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.lg))),
      ),
      dialogTheme: DialogThemeData(backgroundColor: AppColors.surface2),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith(
          (states) => states.contains(WidgetState.selected) ? AppColors.onAccent : AppColors.text2,
        ),
        trackColor: WidgetStateProperty.resolveWith(
          (states) => states.contains(WidgetState.selected) ? AppColors.accent : AppColors.surface3,
        ),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      badgeTheme: BadgeThemeData(backgroundColor: AppColors.highlight, textColor: AppColors.bg),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: AppColors.accentText),
    );
  }
}
