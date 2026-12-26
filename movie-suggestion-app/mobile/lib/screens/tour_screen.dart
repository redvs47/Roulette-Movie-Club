import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';

import '../theme/app_theme.dart';

const _steps = <(IconData, String, String)>[
  (Icons.movie_filter_rounded, 'Everyone Suggests a Movie', 'When your club starts a movie night, each member adds one movie to the wheel.'),
  (Icons.casino_rounded, 'The Wheel Picks', "Spin it and the wheel lands on tonight's movie. Your club never repeats a movie it already watched."),
  (Icons.front_hand_rounded, 'One Veto Each', 'Not feeling the pick? Everyone gets one veto per movie night, and the wheel spins again without that movie.'),
  (Icons.star_rounded, 'Watch, Then Review', 'Watch on your own or as a party. Then record a short video review and give it stars.'),
  (Icons.forum_rounded, 'Then the Discussion Opens', "Once you've watched and sent your video review, you can see everyone else's and join the chat."),
];

/// A quick tour after sign-up, and again anytime from Settings
class TourScreen extends StatefulWidget {
  const TourScreen({super.key});

  @override
  State<TourScreen> createState() => _TourScreenState();
}

class _TourScreenState extends State<TourScreen> {
  final _pages = PageController();
  int _i = 0;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  void _done() => Navigator.of(context).pop();

  @override
  Widget build(BuildContext context) {
    final last = _i == _steps.length - 1;
    final reduce = MediaQuery.of(context).disableAnimations;
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          Align(alignment: Alignment.centerRight, child: TextButton(onPressed: _done, child: const Text('Skip the Tour'))),
          Expanded(
            child: PageView(
              controller: _pages,
              onPageChanged: (i) => setState(() => _i = i),
              children: [
                for (final s in _steps)
                  Padding(
                    padding: const EdgeInsets.all(AppSpace.xl),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      ExcludeSemantics(child: Icon(s.$1, size: 96, color: AppColors.accent)),
                      const SizedBox(height: AppSpace.xl),
                      Semantics(header: true, child: Text(AppColors.current.headline(s.$2), textAlign: TextAlign.center, style: AppColors.current.displayStyle(30))),
                      const SizedBox(height: AppSpace.md),
                      Text(s.$3, textAlign: TextAlign.center, style: TextStyle(color: AppColors.text2, fontSize: 17, height: 1.4)),
                    ]),
                  ),
              ],
            ),
          ),
          Semantics(
            label: tr('Step ${_i + 1} of ${_steps.length}'),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var j = 0; j < _steps.length; j++)
                AnimatedContainer(
                  duration: reduce ? Duration.zero : const Duration(milliseconds: 200),
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  width: j == _i ? 22 : 8,
                  height: 8,
                  decoration: BoxDecoration(color: j == _i ? AppColors.accent : AppColors.surface3, borderRadius: BorderRadius.circular(4)),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.all(AppSpace.lg),
            child: Row(children: [
              if (_i > 0)
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => reduce ? _pages.jumpToPage(_i - 1) : _pages.previousPage(duration: const Duration(milliseconds: 250), curve: Curves.easeOut),
                    child: const Text('Back'),
                  ),
                ),
              if (_i > 0) const SizedBox(width: AppSpace.sm),
              Expanded(
                child: ElevatedButton(
                  onPressed: last
                      ? _done
                      : () => reduce ? _pages.jumpToPage(_i + 1) : _pages.nextPage(duration: const Duration(milliseconds: 250), curve: Curves.easeOut),
                  child: Text(last ? "Let's Go" : 'Next'),
                ),
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}
