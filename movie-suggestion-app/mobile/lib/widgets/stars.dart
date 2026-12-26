import 'package:flutter/material.dart';
import 'package:movie_suggestion_app/i18n/i18n.dart';

import '../theme/app_theme.dart';

/// Read-only stars, e.g. 4 of 5
class StarRow extends StatelessWidget {
  final num value;
  final double size;

  const StarRow(this.value, {super.key, this.size = 14});

  @override
  Widget build(BuildContext context) {
    final n = value.round().clamp(0, 5);
    return Semantics(
      label: tr('$n out of 5 stars'),
      excludeSemantics: true,
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        for (var i = 1; i <= 5; i++)
          Icon(Icons.star_rounded,
              size: size, color: i <= n ? AppColors.accentText : AppColors.text3.withValues(alpha: 0.35)),
      ]),
    );
  }
}

/// Tappable stars for giving a rating
class StarInput extends StatelessWidget {
  final int value;
  final ValueChanged<int> onChanged;
  final double size;

  const StarInput({super.key, required this.value, required this.onChanged, this.size = 36});

  @override
  Widget build(BuildContext context) {
    return Row(mainAxisSize: MainAxisSize.min, children: [
      for (var i = 1; i <= 5; i++)
        Semantics(
          button: true,
          selected: value == i,
          label: tr('$i star${i > 1 ? 's' : ''}'),
          child: InkResponse(
            onTap: () => onChanged(i),
            radius: size * 0.7,
            child: Padding(
              padding: const EdgeInsets.all(2),
              child: Icon(Icons.star_rounded,
                  size: size, color: i <= value ? AppColors.accentText : AppColors.text3.withValues(alpha: 0.4)),
            ),
          ),
        ),
    ]);
  }
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const _mesesEs = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const _diasEs = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

/// "Dec 19, 2026", or "19 dic 2026" in Spanish
String shortDate(DateTime? d) {
  if (d == null) return '';
  if (I18n.lang == 'es') return '${d.day} ${_mesesEs[d.month - 1]} ${d.year}';
  return '${_months[d.month - 1]} ${d.day}, ${d.year}';
}

const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/// "Fri, Jan 2 · 8 PM" or "Sat, Jan 3 · 7:30 PM"
String formatSlot(DateTime d) {
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  final m = d.minute == 0 ? '' : ':${d.minute.toString().padLeft(2, '0')}';
  if (I18n.lang == 'es') {
    return '${_diasEs[d.weekday - 1]}, ${d.day} ${_mesesEs[d.month - 1]} · $h$m ${d.hour < 12 ? 'a. m.' : 'p. m.'}';
  }
  return '${_days[d.weekday - 1]}, ${_months[d.month - 1]} ${d.day} · $h$m ${d.hour < 12 ? 'AM' : 'PM'}';
}
