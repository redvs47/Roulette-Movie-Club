// A drop-in for Flutter's Text that shows the text in the app's language.
// Screens import Flutter with `hide Text` and get this one instead, so every
// label, button and message is translated without changing how screens are built.
import 'package:flutter/widgets.dart' as w;
import 'package:flutter/painting.dart';

import 'i18n.dart';

class Text extends w.StatelessWidget {
  final String? data;
  final InlineSpan? textSpan;
  final TextStyle? style;
  final w.StrutStyle? strutStyle;
  final TextAlign? textAlign;
  final TextDirection? textDirection;
  final Locale? locale;
  final bool? softWrap;
  final TextOverflow? overflow;
  final TextScaler? textScaler;
  final int? maxLines;
  final String? semanticsLabel;
  final TextWidthBasis? textWidthBasis;
  final TextHeightBehavior? textHeightBehavior;
  final w.Color? selectionColor;

  const Text(
    String this.data, {
    super.key,
    this.style,
    this.strutStyle,
    this.textAlign,
    this.textDirection,
    this.locale,
    this.softWrap,
    this.overflow,
    this.textScaler,
    this.maxLines,
    this.semanticsLabel,
    this.textWidthBasis,
    this.textHeightBehavior,
    this.selectionColor,
  }) : textSpan = null;

  const Text.rich(
    InlineSpan this.textSpan, {
    super.key,
    this.style,
    this.strutStyle,
    this.textAlign,
    this.textDirection,
    this.locale,
    this.softWrap,
    this.overflow,
    this.textScaler,
    this.maxLines,
    this.semanticsLabel,
    this.textWidthBasis,
    this.textHeightBehavior,
    this.selectionColor,
  }) : data = null;

  static InlineSpan _span(InlineSpan s) {
    if (s is! TextSpan) return s;
    return TextSpan(
      text: s.text == null ? null : tr(s.text!),
      children: s.children?.map(_span).toList(),
      style: s.style,
      recognizer: s.recognizer,
      mouseCursor: s.mouseCursor,
      onEnter: s.onEnter,
      onExit: s.onExit,
      semanticsLabel: s.semanticsLabel == null ? null : tr(s.semanticsLabel!),
      locale: s.locale,
      spellOut: s.spellOut,
    );
  }

  @override
  w.Widget build(w.BuildContext context) {
    final label = semanticsLabel == null ? null : tr(semanticsLabel!);
    if (textSpan != null) {
      return w.Text.rich(_span(textSpan!),
          style: style, strutStyle: strutStyle, textAlign: textAlign, textDirection: textDirection, locale: locale, softWrap: softWrap,
          overflow: overflow, textScaler: textScaler, maxLines: maxLines, semanticsLabel: label, textWidthBasis: textWidthBasis,
          textHeightBehavior: textHeightBehavior, selectionColor: selectionColor);
    }
    return w.Text(tr(data!),
        style: style, strutStyle: strutStyle, textAlign: textAlign, textDirection: textDirection, locale: locale, softWrap: softWrap,
        overflow: overflow, textScaler: textScaler, maxLines: maxLines, semanticsLabel: label, textWidthBasis: textWidthBasis,
        textHeightBehavior: textHeightBehavior, selectionColor: selectionColor);
  }
}
