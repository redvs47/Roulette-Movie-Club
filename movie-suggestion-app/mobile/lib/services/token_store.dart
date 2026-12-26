import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Where the login token is kept.
abstract class TokenStore {
  Future<String?> read();
  Future<void> write(String token);
  Future<void> delete();
}

/// The iPhone Keychain (and Android's encrypted storage). The token stays on
/// this device: it is not copied to other devices or into backups.
class SecureTokenStore implements TokenStore {
  static const _key = 'reel-login-token';
  final FlutterSecureStorage _storage;

  SecureTokenStore([FlutterSecureStorage? storage])
      : _storage = storage ??
            const FlutterSecureStorage(
              iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
            );

  @override
  Future<String?> read() => _storage.read(key: _key);

  @override
  Future<void> write(String token) => _storage.write(key: _key, value: token);

  @override
  Future<void> delete() => _storage.delete(key: _key);
}

/// Keeps the token in memory only, for the demo and for tests.
class MemoryTokenStore implements TokenStore {
  String? _token;
  MemoryTokenStore([this._token]);

  @override
  Future<String?> read() async => _token;

  @override
  Future<void> write(String token) async => _token = token;

  @override
  Future<void> delete() async => _token = null;
}
