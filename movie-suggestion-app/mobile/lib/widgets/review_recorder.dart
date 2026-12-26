import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:video_player/video_player.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../util/session_logic.dart';
import 'common.dart';

/// Reads a local video's length, or null if the player can't tell
Future<double?> localVideoSeconds(String path) async {
  final c = VideoPlayerController.file(File(path));
  try {
    await c.initialize();
    final d = c.value.duration;
    return d == Duration.zero ? null : d.inMilliseconds / 1000.0;
  } catch (_) {
    return null;
  } finally {
    await c.dispose();
  }
}

/// Records (front camera, 3-minute cap) or picks a video, previews it and
/// uploads it as this member's review
class ReviewRecorder extends StatefulWidget {
  final int sessionId;
  final VoidCallback onSubmitted;

  const ReviewRecorder({super.key, required this.sessionId, required this.onSubmitted});

  @override
  State<ReviewRecorder> createState() => _ReviewRecorderState();
}

class _ReviewRecorderState extends State<ReviewRecorder> {
  final _picker = ImagePicker();
  XFile? _clip;
  double? _seconds;
  VideoPlayerController? _preview;
  bool _uploading = false;

  @override
  void dispose() {
    _preview?.dispose();
    super.dispose();
  }

  Future<void> _get(ImageSource source) async {
    try {
      final file = await _picker.pickVideo(
        source: source,
        maxDuration: const Duration(seconds: maxReviewSeconds),
        preferredCameraDevice: CameraDevice.front,
      );
      if (file == null) return;
      final seconds = await localVideoSeconds(file.path);
      if (seconds != null && seconds > maxReviewSeconds + 1) {
        if (mounted) showMessage(context, 'That video is ${formatSeconds(seconds)} long. Reviews can be up to 3 minutes.');
        return;
      }
      await _preview?.dispose();
      final preview = VideoPlayerController.file(File(file.path));
      await preview.initialize();
      if (!mounted) {
        await preview.dispose();
        return;
      }
      setState(() {
        _clip = file;
        _seconds = seconds;
        _preview = preview;
      });
    } catch (_) {
      if (mounted) showMessage(context, 'Could not open the camera or your videos. Check the app permissions.');
    }
  }

  Future<void> _upload() async {
    final clip = _clip;
    if (clip == null) return;
    setState(() => _uploading = true);
    try {
      await context.read<ApiService>().uploadReview(widget.sessionId, clip.path, durationSeconds: _seconds);
      if (!mounted) return;
      showMessage(context, 'Review posted. Reviews and chat are unlocked.');
      widget.onSubmitted();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  void _reset() {
    _preview?.dispose();
    setState(() {
      _clip = null;
      _seconds = null;
      _preview = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final preview = _preview;
    return SectionCard(
      title: 'Your video review',
      subtitle: "Up to 3 minutes. Posting it unlocks the chat and everyone else's reviews.",
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (preview == null) ...[
            ElevatedButton.icon(
              onPressed: () => _get(ImageSource.camera),
              icon: const Icon(Icons.videocam_outlined),
              label: const Text('Record a review'),
            ),
            const SizedBox(height: AppSpace.sm),
            OutlinedButton.icon(
              onPressed: () => _get(ImageSource.gallery),
              icon: const Icon(Icons.video_library_outlined),
              label: const Text('Choose a video'),
            ),
          ] else ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.md),
              child: AspectRatio(
                aspectRatio: preview.value.aspectRatio,
                child: GestureDetector(
                  onTap: () => setState(() => preview.value.isPlaying ? preview.pause() : preview.play()),
                  child: Stack(alignment: Alignment.center, children: [
                    VideoPlayer(preview),
                    if (!preview.value.isPlaying) const Icon(Icons.play_circle_fill, color: Colors.white, size: 56),
                  ]),
                ),
              ),
            ),
            if (_seconds != null) ...[
              const SizedBox(height: AppSpace.xs),
              Text('Length ${formatSeconds(_seconds!)}', style: TextStyle(color: AppColors.text2)),
            ],
            const SizedBox(height: AppSpace.md),
            ElevatedButton(
              onPressed: _uploading ? null : _upload,
              child: _uploading
                  ? Row(mainAxisSize: MainAxisSize.min, children: [
                      SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.onAccent)),
                      const SizedBox(width: AppSpace.sm),
                      const Text('Uploading…'),
                    ])
                  : const Text('Post my review'),
            ),
            TextButton(onPressed: _uploading ? null : _reset, child: const Text('Start over')),
          ],
        ],
      ),
    );
  }
}
