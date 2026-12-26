import 'package:flutter_test/flutter_test.dart';
import 'package:movie_suggestion_app/util/names.dart';

void main() {
  test('people show as their username exactly as typed, or the name they chose', () {
    expect(displayName(' movie_fan99 '), 'movie_fan99');
    expect(displayName('DeVon'), 'DeVon');
    expect(displayName(''), '');
    expect(displayName(null), '');
  });
}
