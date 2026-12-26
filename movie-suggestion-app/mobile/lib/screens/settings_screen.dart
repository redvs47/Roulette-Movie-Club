import 'package:flutter/material.dart' hide Text;
import '../config/app_config.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../services/theme_controller.dart';
import '../theme/app_theme.dart';
import '../widgets/feedback_form.dart';
import '../widgets/profile_menu.dart';
import 'privacy_screen.dart';
import '../util/notification_types.dart';
import '../widgets/common.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  Map<String, bool>? _prefs;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _api.getPreferences().then((p) {
      if (mounted) setState(() => _prefs = p);
    }).catchError((_) {
      if (mounted) setState(() => _prefs = {});
    });
  }

  Future<void> _toggle(String type, bool enabled) async {
    setState(() => _prefs![type] = enabled);
    try {
      await _api.setPreference(type, enabled);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _prefs![type] = !enabled);
      showMessage(context, e.message);
    }
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: AppSpace.xl, bottom: AppSpace.sm),
        child: Semantics(header: true, child: Text(AppColors.current.headline(text), style: Theme.of(context).textTheme.titleLarge)),
      );

  @override
  Widget build(BuildContext context) {
    final themes = context.watch<ThemeController>();
    final auth = context.watch<AuthService>();
    return Scaffold(
      appBar: AppBar(title: Text(AppColors.current.headline('Settings'))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(AppSpace.lg, 0, AppSpace.lg, AppSpace.xxxl),
        children: [
          _heading('Theme'),
          Text('How Reel Society looks on this phone.', style: TextStyle(color: AppColors.text2)),
          const SizedBox(height: AppSpace.md),
          for (final p in ReelPalette.all) ...[
            ThemeOption(palette: p, selected: themes.palette.id == p.id, onTap: () => themes.select(p)),
            const SizedBox(height: AppSpace.sm),
          ],
          _heading('Reading and Language'),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: themes.easyFont,
            onChanged: themes.setEasyFont,
            title: const Text('Easy-to-Read Font'),
            subtitle: Text('Atkinson Hyperlegible, a font made to be clear for everyone, including people with dyslexia or low vision.',
                style: TextStyle(color: AppColors.text2)),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Language'),
            trailing: DropdownButton<String>(
              value: themes.language,
              onChanged: (v) {
                if (v != null) themes.setLanguage(v);
              },
              items: const [
                DropdownMenuItem(value: 'auto', child: Text('Same as This Phone')),
                DropdownMenuItem(value: 'en', child: Text('English')),
                DropdownMenuItem(value: 'es', child: Text('Español')),
              ],
            ),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.shield_outlined),
            title: const Text('Privacy & Safety'),
            subtitle: Text('Who sees your profile, blocked people, password, your data', style: TextStyle(color: AppColors.text2)),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PrivacyScreen())),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.tour_outlined),
            title: const Text('Take the Quick Tour'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.pushNamed(context, '/tour'),
          ),
          _heading('Notifications'),
          Text('Choose what you hear about. You can also mute a whole club from its card.', style: TextStyle(color: AppColors.text2)),
          if (_prefs == null)
            const Padding(padding: EdgeInsets.all(AppSpace.xl), child: Center(child: CircularProgressIndicator()))
          else
            ...notificationTypeLabels.entries.map((e) => SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(e.value),
                  value: _prefs![e.key] ?? true,
                  onChanged: (v) => _toggle(e.key, v),
                )),
          _heading('Send Feedback'),
          Text('Found a bug, or have an idea? It goes straight to the people who run Reel Society.', style: TextStyle(color: AppColors.text2)),
          const SizedBox(height: AppSpace.sm),
          const FeedbackForm(),
          _heading('About'),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.info_outline),
            title: const Text('About Reel Society'),
            subtitle: Text('Credits for movie and streaming data', style: TextStyle(color: AppColors.text2)),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.pushNamed(context, '/about'),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.privacy_tip_outlined),
            title: const Text('Privacy Policy'),
            trailing: const Icon(Icons.open_in_new),
            onTap: () => launchUrl(AppConfig.legalPage('privacy', I18n.lang), mode: LaunchMode.externalApplication),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.gavel_outlined),
            title: const Text('Terms and Community Rules'),
            trailing: const Icon(Icons.open_in_new),
            onTap: () => launchUrl(AppConfig.legalPage('terms', I18n.lang), mode: LaunchMode.externalApplication),
          ),
          _heading('Account'),
          Row(children: [
            Expanded(
              child: Text.rich(TextSpan(children: [
                const TextSpan(text: 'Signed in as '),
                TextSpan(text: auth.user?.username ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
              ])),
            ),
            OutlinedButton(
              onPressed: () => confirmLogOut(context),
              child: const Text('Log Out'),
            ),
          ]),
        ],
      ),
    );
  }
}

/// One theme in the picker, with a small preview drawn in its own colors.
class ThemeOption extends StatelessWidget {
  final ReelPalette palette;
  final bool selected;
  final VoidCallback onTap;

  const ThemeOption({super.key, required this.palette, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final p = palette;
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      button: true,
      label: tr('${p.name}. ${p.note}'),
      excludeSemantics: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
        child: Container(
          padding: const EdgeInsets.all(AppSpace.sm),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppColors.current.cardRadius),
            border: Border.all(color: selected ? AppColors.text : AppColors.border, width: selected ? 2 : 1),
          ),
          child: Row(children: [
            Container(
              width: 112,
              height: 76,
              padding: const EdgeInsets.all(AppSpace.sm),
              decoration: BoxDecoration(color: p.bg, borderRadius: BorderRadius.circular(4), border: Border.all(color: p.border)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                if (p.isMarquee)
                  Row(children: [
                    for (var i = 0; i < 7; i++)
                      Container(
                        width: 4,
                        height: 4,
                        margin: const EdgeInsets.only(right: 6),
                        decoration: BoxDecoration(shape: BoxShape.circle, color: p.highlight.withValues(alpha: i.isEven ? 1 : 0.45)),
                      ),
                  ])
                else
                  Container(height: 1, color: p.text),
                Text(p.headline('Movie Night'),
                    maxLines: 1,
                    style: TextStyle(
                        fontFamily: p.displayFont,
                        fontWeight: p.isMarquee ? FontWeight.w900 : FontWeight.w700,
                        fontSize: 17,
                        height: 1,
                        color: p.text)),
                Row(children: [
                  Container(width: 40, height: 12, decoration: BoxDecoration(color: p.accent, borderRadius: BorderRadius.circular(p.isMarquee ? 4 : 1))),
                  const SizedBox(width: 6),
                  Expanded(child: Container(height: 4, color: p.highlight.withValues(alpha: 0.6))),
                ]),
              ]),
            ),
            const SizedBox(width: AppSpace.md),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(p.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                const SizedBox(height: 2),
                Text(p.note, style: TextStyle(color: AppColors.text2, fontSize: 13)),
              ]),
            ),
            Icon(selected ? Icons.radio_button_checked : Icons.radio_button_unchecked, color: selected ? AppColors.text : AppColors.text3),
          ]),
        ),
      ),
    );
  }
}
