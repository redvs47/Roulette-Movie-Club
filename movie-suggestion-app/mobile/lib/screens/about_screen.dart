import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:url_launcher/url_launcher.dart';

import '../theme/app_theme.dart';
import 'auth_screen.dart' show BrandMark;

/// About and credits. TMDB asks for its approved logo and this exact notice in
/// an About or Credits section, with its logo less prominent than ours.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  static const tmdbNotice = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';

  Widget _heading(BuildContext context, String text) => Padding(
        padding: const EdgeInsets.only(top: AppSpace.xl, bottom: AppSpace.sm),
        child: Semantics(header: true, child: Text(AppColors.current.headline(text), style: Theme.of(context).textTheme.titleLarge)),
      );

  Widget _link(String label, String url) => InkWell(
        onTap: () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpace.xs),
          child: Text(label, style: TextStyle(color: AppColors.accentText, decoration: TextDecoration.underline)),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(AppColors.current.headline('About'))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.lg, AppSpace.lg, AppSpace.xxxl),
        children: [
          const Center(child: BrandMark(size: 72)),
          const SizedBox(height: AppSpace.md),
          Center(
            child: Text(AppColors.current.headline('Reel Society'),
                style: TextStyle(fontFamily: AppColors.current.displayFont, fontSize: 30, fontWeight: FontWeight.w900, color: AppColors.text)),
          ),
          const SizedBox(height: AppSpace.xs),
          Center(child: Text('Movie nights for your club', style: TextStyle(color: AppColors.text2))),
          _heading(context, 'Movie Data'),
          Semantics(
            label: tr('The Movie Database (TMDB) logo'),
            image: true,
            child: Align(
              alignment: Alignment.centerLeft,
              // TMDB's approved "Alt short (blue)" logo, unchanged, on a white plate so it reads in every theme
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(6)),
                child: Image.asset('assets/images/tmdb-logo.png', height: 16, semanticLabel: tr('The Movie Database (TMDB) logo')),
              ),
            ),
          ),
          const SizedBox(height: AppSpace.sm),
          Text(tmdbNotice, style: TextStyle(color: AppColors.text)),
          Text('Movie details, posters and cast come from The Movie Database (TMDB).', style: TextStyle(color: AppColors.text2)),
          _link('themoviedb.org', 'https://www.themoviedb.org/'),
          _heading(context, 'Where to Watch'),
          Text('Streaming availability data from Watchmode.', style: TextStyle(color: AppColors.text)),
          _link('watchmode.com', 'https://www.watchmode.com/'),
          Text('When Watchmode isn\'t set up, the list comes from JustWatch, through TMDB.', style: TextStyle(color: AppColors.text2)),
          _heading(context, 'Fonts'),
          Text('Big Shoulders Display, Instrument Sans, Fraunces and Public Sans, under the SIL Open Font License.',
              style: TextStyle(color: AppColors.text2)),
        ],
      ),
    );
  }
}
