import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';

import '../theme/app_theme.dart';
import '../widgets/tastes_editor.dart';

/// Right after sign-up: a few quick, skippable questions, then the quick tour.
/// Everything here can be changed later on the Profile.
class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    void next() => Navigator.pushReplacementNamed(context, '/tour');
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: const Text('A Few Quick Questions'),
        actions: [TextButton(onPressed: next, child: const Text('Skip'))],
      ),
      body: ListView(
        padding: const EdgeInsets.all(AppSpace.lg),
        children: [
          Text('Answer any you like, or skip them all. You can change these anytime on your Profile.',
              style: TextStyle(color: AppColors.text2)),
          const SizedBox(height: AppSpace.lg),
          const TastesEditor(),
          Divider(color: AppColors.border, height: AppSpace.xl),
          Text('Import From Letterboxd', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 4),
          Text('Already on Letterboxd? You can bring in your history on the Reel Society website, from your Profile.',
              style: TextStyle(color: AppColors.text2, fontSize: 13)),
          const SizedBox(height: AppSpace.xl),
          ElevatedButton(onPressed: next, child: const Text('Continue')),
          const SizedBox(height: AppSpace.xl),
        ],
      ),
    );
  }
}
