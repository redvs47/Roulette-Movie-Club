import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';

/// Movie-style avatars a member can pick instead of a photo
const avatarPresets = <(String, String, IconData, Color)>[
  ('popcorn', 'Popcorn', Icons.fastfood_rounded, Color(0xFFE8B04B)),
  ('clapper', 'Clapperboard', Icons.movie_creation_rounded, Color(0xFF5B7CFA)),
  ('reel', 'Film Reel', Icons.camera_roll_rounded, Color(0xFFE05A47)),
  ('ticket', 'Ticket', Icons.confirmation_number_rounded, Color(0xFF3FB68B)),
  ('camera', 'Camera', Icons.videocam_rounded, Color(0xFF8B6CF0)),
  ('glasses', '3D Glasses', Icons.visibility_rounded, Color(0xFFE0679A)),
  ('star', 'Star', Icons.star_rounded, Color(0xFFF2C94C)),
  ('chair', "Director's Chair", Icons.chair_rounded, Color(0xFF4BA3C7)),
];

/// A member's picture: their photo, their movie avatar, or the first letter of their name
class AvatarView extends StatelessWidget {
  final Map<String, dynamic>? avatar;
  final String name;
  final double size;

  const AvatarView({super.key, required this.avatar, required this.name, this.size = 36});

  @override
  Widget build(BuildContext context) {
    final a = avatar;
    final label = name.isEmpty ? 'Profile picture' : "$name's picture";
    Widget child;
    if (a != null && a['kind'] == 'photo' && a['url'] is String) {
      child = ClipOval(
        child: Image.network(ApiService.mediaUrl(a['url'] as String), width: size, height: size, fit: BoxFit.cover,
            errorBuilder: (_, __, ___) => _Letter(name: name, size: size)),
      );
    } else {
      final preset = a != null && a['kind'] == 'preset' ? avatarPresets.where((p) => p.$1 == a['id']).firstOrNull : null;
      child = preset != null
          ? Container(
              width: size,
              height: size,
              decoration: BoxDecoration(color: preset.$4, shape: BoxShape.circle),
              child: Icon(preset.$3, color: Colors.white, size: size * 0.56),
            )
          : _Letter(name: name, size: size);
    }
    return Semantics(label: label, image: true, child: ExcludeSemantics(child: child));
  }
}

class _Letter extends StatelessWidget {
  final String name;
  final double size;
  const _Letter({required this.name, required this.size});

  @override
  Widget build(BuildContext context) {
    final letter = name.trim().isEmpty ? '?' : name.trim()[0].toUpperCase();
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: AppColors.surface3, shape: BoxShape.circle),
      child: Text(letter, style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800, fontSize: size * 0.42)),
    );
  }
}

/// The eight movie avatars as a pickable row
class AvatarChoices extends StatelessWidget {
  final String? value;
  final ValueChanged<String> onPick;
  const AvatarChoices({super.key, required this.value, required this.onPick});

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        for (final p in avatarPresets)
          Semantics(
            button: true,
            selected: value == p.$1,
            label: p.$2,
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: () => onPick(p.$1),
              child: Container(
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: value == p.$1 ? AppColors.accent : Colors.transparent, width: 2),
                ),
                child: AvatarView(avatar: {'kind': 'preset', 'id': p.$1}, name: p.$2, size: 46),
              ),
            ),
          ),
      ],
    );
  }
}
