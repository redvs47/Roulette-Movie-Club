import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import '../util/session_logic.dart';

class SectionCard extends StatelessWidget {
  final String? title;
  final String? subtitle;
  final Widget child;
  final Widget? trailing;

  const SectionCard({super.key, this.title, this.subtitle, required this.child, this.trailing});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpace.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (title != null)
              Row(
                children: [
                  Expanded(child: Text(title!, style: t.titleLarge)),
                  if (trailing != null) trailing!,
                ],
              ),
            if (subtitle != null) ...[
              const SizedBox(height: AppSpace.xs),
              Text(subtitle!, style: t.bodyMedium?.copyWith(color: AppColors.text2)),
            ],
            if (title != null || subtitle != null) const SizedBox(height: AppSpace.md),
            child,
          ],
        ),
      ),
    );
  }
}

class StatusPill extends StatelessWidget {
  final String label;
  final Color color;
  final Color background;

  const StatusPill(this.label, {super.key, this.color = AppColors.text2, this.background = AppColors.surface3});

  const StatusPill.accent(this.label, {super.key})
      : color = AppColors.accentText,
        background = AppColors.accentTint;

  const StatusPill.success(this.label, {super.key})
      : color = AppColors.success,
        background = const Color(0x263DD68C);

  const StatusPill.warning(this.label, {super.key})
      : color = AppColors.warning,
        background = const Color(0x26F5B544);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(AppRadius.pill)),
      child: Text(label, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w700)),
    );
  }
}

class EmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? message;
  final Widget? action;

  const EmptyState({super.key, required this.icon, required this.title, this.message, this.action});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: AppSpace.xxl, horizontal: AppSpace.lg),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: Column(
        children: [
          Icon(icon, size: 40, color: AppColors.text3),
          const SizedBox(height: AppSpace.md),
          Text(title, style: t.titleMedium, textAlign: TextAlign.center),
          if (message != null) ...[
            const SizedBox(height: AppSpace.xs),
            Text(message!, style: t.bodyMedium?.copyWith(color: AppColors.text2), textAlign: TextAlign.center),
          ],
          if (action != null) ...[const SizedBox(height: AppSpace.lg), action!],
        ],
      ),
    );
  }
}

class ErrorBanner extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;

  const ErrorBanner(this.message, {super.key, this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(AppSpace.md),
      decoration: BoxDecoration(
        color: const Color(0x1FFF5A5F),
        border: Border.all(color: const Color(0x59FF5A5F)),
        borderRadius: BorderRadius.circular(AppRadius.md),
      ),
      child: Row(
        children: [
          const Icon(Icons.error_outline, color: AppColors.danger, size: 20),
          const SizedBox(width: AppSpace.sm),
          Expanded(child: Text(message, style: const TextStyle(color: Color(0xFFFFB3B5)))),
          if (onRetry != null) TextButton(onPressed: onRetry, child: const Text('Retry')),
        ],
      ),
    );
  }
}

class Avatar extends StatelessWidget {
  final String name;
  final double size;

  const Avatar(this.name, {super.key, this.size = 36});

  @override
  Widget build(BuildContext context) {
    return CircleAvatar(
      radius: size / 2,
      backgroundColor: AppColors.surface3,
      child: Text(initials(name), style: TextStyle(fontSize: size * 0.36, fontWeight: FontWeight.w800, color: AppColors.text)),
    );
  }
}

class Poster extends StatelessWidget {
  final String? path;
  final String title;
  final double? width;
  final String size;

  const Poster({super.key, required this.path, required this.title, this.width, this.size = 'w342'});

  @override
  Widget build(BuildContext context) {
    final fallback = Container(
      color: AppColors.surface2,
      alignment: Alignment.center,
      padding: const EdgeInsets.all(AppSpace.sm),
      child: Text(title, textAlign: TextAlign.center, style: const TextStyle(color: AppColors.text2, fontWeight: FontWeight.w700)),
    );
    return SizedBox(
      width: width,
      child: AspectRatio(
        aspectRatio: 2 / 3,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(AppRadius.md),
          child: (path == null || path!.isEmpty)
              ? fallback
              : Image.network(
                  posterUrl(path, size: size),
                  fit: BoxFit.cover,
                  semanticLabel: '$title poster',
                  loadingBuilder: (context, child, progress) =>
                      progress == null ? child : Container(color: AppColors.surface2),
                  errorBuilder: (context, error, stack) => fallback,
                ),
        ),
      ),
    );
  }
}

void showMessage(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

String formatDateTime(BuildContext context, DateTime? value) {
  if (value == null) return '';
  final local = value.toLocal();
  final loc = MaterialLocalizations.of(context);
  final time = TimeOfDay.fromDateTime(local).format(context);
  return '${loc.formatMediumDate(local)}, $time';
}
