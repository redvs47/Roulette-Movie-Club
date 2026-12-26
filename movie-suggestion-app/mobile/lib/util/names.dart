/// People's names start with a capital letter on screen. Logins still match what was typed.
String displayName(String? name) {
  final s = (name ?? '').trim();
  return s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
}

