import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import 'avatar.dart';
import 'feedback_form.dart';

/// The profile circle on Home. Tapping it opens Account, Settings, More
/// (Send Feedback and About) and Log Out.
class ProfileMenuButton extends StatelessWidget {
  final VoidCallback onAccount;
  const ProfileMenuButton({super.key, required this.onAccount});

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthService>().user;
    return MenuAnchor(
      // Opens right under the circle, lined up with its right edge
      alignmentOffset: const Offset(0, 4),
      style: const MenuStyle(alignment: AlignmentDirectional.bottomEnd),
      menuChildren: [
        MenuItemButton(leadingIcon: const Icon(Icons.person_outline), onPressed: onAccount, child: const Text('Account')),
        MenuItemButton(
            leadingIcon: const Icon(Icons.settings_outlined),
            onPressed: () => Navigator.pushNamed(context, '/settings'),
            child: const Text('Settings')),
        SubmenuButton(
          leadingIcon: const Icon(Icons.more_horiz),
          menuChildren: [
            MenuItemButton(
                leadingIcon: const Icon(Icons.feedback_outlined), onPressed: () => showFeedbackSheet(context), child: const Text('Send Feedback')),
            MenuItemButton(
                leadingIcon: const Icon(Icons.info_outline), onPressed: () => Navigator.pushNamed(context, '/about'), child: const Text('About')),
          ],
          child: const Text('More'),
        ),
        const Divider(height: 1),
        MenuItemButton(leadingIcon: const Icon(Icons.logout), onPressed: () => confirmLogOut(context), child: const Text('Log Out')),
      ],
      builder: (context, controller, _) => Semantics(
        button: true,
        label: tr('Account menu'),
        excludeSemantics: true,
        child: InkResponse(
          radius: 24,
          onTap: () => controller.isOpen ? controller.close() : controller.open(),
          child: SizedBox(
            width: 48,
            height: 48,
            child: Center(child: AvatarView(avatar: user?.avatar, name: user?.name ?? '', size: 32)),
          ),
        ),
      ),
    );
  }
}

/// Send Feedback as a sheet, from anywhere
Future<void> showFeedbackSheet(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(AppSpace.lg, 0, AppSpace.lg, AppSpace.lg + MediaQuery.of(ctx).viewInsets.bottom),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text('Send Feedback', style: Theme.of(ctx).textTheme.titleLarge),
            const SizedBox(height: AppSpace.xs),
            Text('Found a bug, or have an idea? It goes straight to the people who run Reel Society.',
                style: TextStyle(color: AppColors.text2)),
            const SizedBox(height: AppSpace.md),
            const FeedbackForm(),
          ]),
        ),
      ),
    );

/// Asks first, then logs out and goes back to the start
Future<void> confirmLogOut(BuildContext context) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Log out of Reel Society?'),
      content: const Text('You can log back in anytime.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Log Out')),
      ],
    ),
  );
  if (ok != true || !context.mounted) return;
  final auth = context.read<AuthService>();
  Navigator.of(context).popUntil((r) => r.isFirst);
  await auth.logout();
}
