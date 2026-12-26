import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:movie_suggestion_app/widgets/video_source.dart';

void main() {
  test('a missing camera, as in the Simulator, points people to their library', () {
    expect(VideoSource.messageFor('no_available_camera', ImageSource.camera), contains('choose a video from your library'));
    expect(VideoSource.messageFor('camera_access_denied', ImageSource.camera), contains('Settings'));
    expect(VideoSource.messageFor('photo_access_denied', ImageSource.gallery), contains('Settings'));
    expect(VideoSource.messageFor('', ImageSource.camera), contains('library'));
  });
}
