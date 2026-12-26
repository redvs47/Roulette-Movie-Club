import 'package:flutter/foundation.dart';

/// Holds the invite token from a link until the user is logged in and the
/// dashboard can send the join request
class PendingInvite extends ChangeNotifier {
  String? code;

  void set(String? value) {
    code = value;
    notifyListeners();
  }

  String? take() {
    final c = code;
    code = null;
    return c;
  }
}
