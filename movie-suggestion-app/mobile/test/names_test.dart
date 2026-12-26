import 'package:flutter_test/flutter_test.dart';
import 'package:movie_suggestion_app/models/models.dart';
import 'package:movie_suggestion_app/util/names.dart';

void main() {
  test('names start with a capital letter and keep the rest as typed', () {
    expect(displayName('maya'), 'Maya');
    expect(displayName('movie_fan99'), 'Movie_fan99');
    expect(displayName('DeVon'), 'DeVon');
    expect(displayName(''), '');
    expect(displayName(null), '');
  });

  test('names from the server are shown capitalized', () {
    final p = PendingRequest.fromJson({'id': 1, 'user_id': 2, 'username': 'sam'});
    expect(p.username, 'Sam');
  });
}
