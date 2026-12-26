import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../theme/app_theme.dart';
import '../util/session_logic.dart' show maxReviewSeconds;
import 'common.dart';

/// Opens the camera or the video library for a clip of up to 3 minutes.
/// Returns null when the person cancels or the source can't be used, after
/// saying why in plain words.
class VideoSource {
  /// Set once the camera turns out to be missing, as in the iOS Simulator,
  /// so screens can stop offering Record.
  static final noCamera = ValueNotifier<bool>(false);

  static Future<XFile?> pick(BuildContext context, ImageSource source, {ImagePicker? picker}) async {
    try {
      return await (picker ?? ImagePicker()).pickVideo(
        source: source,
        maxDuration: const Duration(seconds: maxReviewSeconds),
        preferredCameraDevice: CameraDevice.front,
      );
    } on PlatformException catch (e) {
      if (!context.mounted) return null;
      showMessage(context, messageFor(e.code, source));
      if (e.code == 'no_available_camera') noCamera.value = true;
      return null;
    } catch (_) {
      if (context.mounted) showMessage(context, messageFor('', source));
      return null;
    }
  }

  /// What to tell the person for an error code from the picker.
  static String messageFor(String code, ImageSource source) {
    switch (code) {
      case 'no_available_camera':
        return 'This device has no camera, so choose a video from your library instead.';
      case 'camera_access_denied':
        return 'Reel Society needs the camera. You can turn it on in Settings > Reel Society.';
      case 'photo_access_denied':
        return 'Reel Society needs your videos. You can turn that on in Settings > Reel Society.';
      default:
        return source == ImageSource.camera
            ? 'Could not open the camera. You can choose a video from your library instead.'
            : 'Could not open your videos. Check the app permissions in Settings.';
    }
  }

  /// Asks whether to record or choose a video, as a bottom sheet.
  static Future<ImageSource?> ask(BuildContext context) {
    return showModalBottomSheet<ImageSource>(
      context: context,
      builder: (ctx) => SafeArea(
        child: ValueListenableBuilder<bool>(
          valueListenable: noCamera,
          builder: (ctx, missing, _) => Column(mainAxisSize: MainAxisSize.min, children: [
            ListTile(
              leading: const Icon(Icons.videocam_outlined),
              title: const Text('Record a Video'),
              subtitle: missing ? Text('No camera on this device', style: TextStyle(color: AppColors.text3)) : null,
              enabled: !missing,
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.video_library_outlined),
              title: const Text('Choose from Library'),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
            const SizedBox(height: AppSpace.sm),
          ]),
        ),
      ),
    );
  }
}
