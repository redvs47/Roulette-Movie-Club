import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:video_player/video_player.dart';

import '../theme/app_theme.dart';

/// Plays a signed review video. Tap to play or pause.
class VideoPlayerWidget extends StatefulWidget {
  final String videoUrl;
  final double aspectRatio;

  /// WebVTT captions, shown by default and switchable with the CC button
  final String? captions;
  final String? label;

  const VideoPlayerWidget({super.key, required this.videoUrl, this.aspectRatio = 9 / 16, this.captions, this.label});

  @override
  State<VideoPlayerWidget> createState() => _VideoPlayerWidgetState();
}

class _VideoPlayerWidgetState extends State<VideoPlayerWidget> {
  VideoPlayerController? _controller;
  bool _error = false;
  bool _showCaptions = true;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final caps = widget.captions;
    final c = VideoPlayerController.networkUrl(
      Uri.parse(widget.videoUrl),
      closedCaptionFile: caps == null || caps.isEmpty ? null : Future.value(WebVTTCaptionFile(caps)),
    );
    _controller = c;
    try {
      await c.initialize();
      c.addListener(_tick);
      if (mounted) setState(() {});
    } catch (_) {
      if (mounted) setState(() => _error = true);
    }
  }

  void _tick() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _controller?.removeListener(_tick);
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = _controller;
    final ready = c != null && c.value.isInitialized;
    final hasCaptions = (widget.captions ?? '').isNotEmpty;
    return Semantics(
      label: tr(widget.label ?? 'Video'),
      hint: ready ? (c.value.isPlaying ? 'Double tap to pause' : 'Double tap to play') : null,
      child: ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: AspectRatio(
        aspectRatio: ready ? c.value.aspectRatio : widget.aspectRatio,
        child: Container(
          color: Colors.black,
          child: _error
              ? Center(
                  child: Text('This video could not be loaded.\nPull to refresh for a new link.',
                      textAlign: TextAlign.center, style: TextStyle(color: AppColors.text2)),
                )
              : !ready
                  ? const Center(child: CircularProgressIndicator())
                  : GestureDetector(
                      onTap: () => c.value.isPlaying ? c.pause() : c.play(),
                      child: Stack(alignment: Alignment.center, children: [
                        VideoPlayer(c),
                        if (hasCaptions && _showCaptions)
                          Positioned(left: 8, right: 8, bottom: 22, child: ClosedCaption(text: c.value.caption.text)),
                        if (hasCaptions)
                          Positioned(
                            top: 4,
                            right: 4,
                            child: IconButton(
                              tooltip: tr(_showCaptions ? 'Hide Captions' : 'Show Captions'),
                              onPressed: () => setState(() => _showCaptions = !_showCaptions),
                              icon: Icon(_showCaptions ? Icons.closed_caption : Icons.closed_caption_off, color: Colors.white),
                            ),
                          ),
                        if (!c.value.isPlaying)
                          Container(
                            decoration: const BoxDecoration(color: Color(0x99000000), shape: BoxShape.circle),
                            padding: const EdgeInsets.all(12),
                            child: const Icon(Icons.play_arrow, color: Colors.white, size: 36),
                          ),
                        Positioned(
                          left: 0,
                          right: 0,
                          bottom: 0,
                          child: VideoProgressIndicator(c, allowScrubbing: true, colors: VideoProgressColors(playedColor: AppColors.accent)),
                        ),
                      ]),
                    ),
        ),
      ),
    ),
    );
  }
}
