import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';

import '../util/session_logic.dart';

/// Square club art: the club's gradient with its initials
class ClubArt extends StatelessWidget {
  final String name;
  final double size;
  final double radius;

  const ClubArt(this.name, {super.key, this.size = 48, this.radius = 6});

  @override
  Widget build(BuildContext context) {
    final art = clubArt(name);
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(radius),
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(art.from), Color(art.to)],
          ),
        ),
        child: Text(
          art.letters,
          style: TextStyle(color: Colors.white.withValues(alpha: 0.92), fontWeight: FontWeight.w800, fontSize: size / 3.2),
        ),
      ),
    );
  }
}
