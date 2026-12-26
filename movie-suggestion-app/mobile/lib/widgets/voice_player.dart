import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:video_player/video_player.dart';

import '../theme/app_theme.dart';
import 'reviews_sheet.dart' show captionText;

/// Plays a voice review in the chat: a play button, how far along it is, and the
/// words underneath when there are captions.
class VoicePlayer extends StatefulWidget {
  final String url;
  final String? captions;
  final String label;
  final bool onAccent;

  const VoicePlayer({super.key, required this.url, required this.label, this.captions, this.onAccent = false});

  @override
  State<VoicePlayer> createState() => _VoicePlayerState();
}

class _VoicePlayerState extends State<VoicePlayer> {
  VideoPlayerController? _c;
  bool _error = false;

  @override
  void initState() {
    super.initState();
    final c = VideoPlayerController.networkUrl(Uri.parse(widget.url));
    _c = c;
    c.initialize().then((_) {
      c.addListener(_tick);
      if (mounted) setState(() {});
    }).catchError((_) {
      if (mounted) setState(() => _error = true);
    });
  }

  void _tick() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _c?.removeListener(_tick);
    _c?.dispose();
    super.dispose();
  }

  String _time(Duration d) => '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    final c = _c;
    final ready = c != null && c.value.isInitialized;
    final playing = ready && c.value.isPlaying;
    final total = ready ? c.value.duration : Duration.zero;
    final at = ready ? c.value.position : Duration.zero;
    final fraction = total.inMilliseconds == 0 ? 0.0 : (at.inMilliseconds / total.inMilliseconds).clamp(0.0, 1.0);
    final words = captionText(widget.captions);
    return Container(
      padding: const EdgeInsets.all(AppSpace.md),
      decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Semantics(
            button: true,
            label: '${playing ? 'Pause' : 'Play'} ${widget.label}',
            child: IconButton.filled(
              onPressed: !ready
                  ? null
                  : () async {
                      if (playing) {
                        await c.pause();
                      } else {
                        if (at >= total) await c.seekTo(Duration.zero);
                        await c.play();
                      }
                    },
              icon: Icon(playing ? Icons.pause : Icons.play_arrow),
            ),
          ),
          const SizedBox(width: AppSpace.sm),
          Expanded(
            child: _error
                ? Text("This recording couldn't be played.", style: TextStyle(color: AppColors.text2, fontSize: 13))
                : ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(value: fraction, minHeight: 6, backgroundColor: AppColors.surface3),
                  ),
          ),
          const SizedBox(width: AppSpace.sm),
          Text(_time(playing || at > Duration.zero ? at : total), style: TextStyle(color: AppColors.text2, fontSize: 12)),
        ]),
        if (words.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: AppSpace.sm),
            child: Text(words, style: TextStyle(color: AppColors.text, fontSize: 14, height: 1.35)),
          ),
      ]),
    );
  }
}
