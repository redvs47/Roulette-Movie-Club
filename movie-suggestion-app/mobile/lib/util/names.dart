/// People show as the name they chose on their Profile: their username exactly as
/// typed (the default), or their own name. The server sends whichever they picked.
String displayName(String? name) => (name ?? '').trim();
