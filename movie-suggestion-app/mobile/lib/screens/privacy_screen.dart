import 'dart:convert';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/avatar.dart';
import '../widgets/common.dart';
import '../widgets/tastes_editor.dart' show ChoiceTile;
import 'profile_screen.dart' show confirmDialog;

/// Privacy & Safety: who sees your profile, blocked people, password and signing
/// out everywhere, Download My Data and Delete Account
class PrivacyScreen extends StatefulWidget {
  const PrivacyScreen({super.key});

  @override
  State<PrivacyScreen> createState() => _PrivacyScreenState();
}

class _PrivacyScreenState extends State<PrivacyScreen> {
  List<dynamic>? _blocks;
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _deletePw = TextEditingController();
  bool _busy = false;
  bool _deleting = false;
  String? _error;
  String? _note;

  @override
  void initState() {
    super.initState();
    _loadBlocks();
  }

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _deletePw.dispose();
    super.dispose();
  }

  Future<void> _loadBlocks() async {
    try {
      final r = await context.read<ApiService>().get('/me/blocks');
      if (mounted) setState(() => _blocks = r as List);
    } catch (_) {
      if (mounted) setState(() => _blocks = []);
    }
  }

  Future<void> _run(Future<void> Function() fn) async {
    setState(() {
      _busy = true;
      _error = null;
      _note = null;
    });
    try {
      await fn();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthService>();
    final user = auth.user;
    if (user == null) return const SizedBox.shrink();
    final api = context.read<ApiService>();
    final sub = TextStyle(color: AppColors.text2, fontSize: 13);
    return Scaffold(
      appBar: AppBar(title: const Text('Privacy & Safety')),
      body: ListView(padding: const EdgeInsets.all(AppSpace.lg), children: [
        if (_error != null) ...[ErrorBanner(_error!), const SizedBox(height: AppSpace.md)],
        if (_note != null) ...[Text(_note!, style: TextStyle(color: AppColors.success)), const SizedBox(height: AppSpace.md)],
        SectionCard(
          title: 'Who Can See Your Profile',
          child: Column(children: [
            ChoiceTile(
              selected: user.visibility == 'club',
              onTap: _busy ? null : () => _run(() async {
                    await api.put('/me/visibility', {'visibility': 'club'});
                    await auth.updateUser(user.copyWithRaw({'profile_visibility': 'club'}));
                  }),
              title: 'Clubmates only',
              subtitle: 'People in your clubs',
            ),
            ChoiceTile(
              selected: user.visibility == 'link',
              onTap: _busy ? null : () => _run(() async {
                    await api.put('/me/visibility', {'visibility': 'link'});
                    await auth.updateUser(user.copyWithRaw({'profile_visibility': 'link'}));
                  }),
              title: 'Anyone with the link',
              subtitle: 'Signed-in people you share it with',
            ),
          ]),
        ),
        const SizedBox(height: AppSpace.lg),
        SectionCard(
          title: 'Blocked People',
          child: _blocks == null
              ? const Center(child: CircularProgressIndicator())
              : _blocks!.isEmpty
                  ? Text("You haven't blocked anyone. Use the ··· button on a message or review to block someone.", style: sub)
                  : Column(children: [
                      for (final b in _blocks!)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: AvatarView(avatar: b['avatar'] is Map ? Map<String, dynamic>.from(b['avatar']) : null, name: '${b['username']}'),
                          title: Text('${b['username']}'),
                          trailing: TextButton(
                            onPressed: _busy ? null : () => _run(() async {
                                  await api.delete('/me/blocks/${b['user_id']}');
                                  await _loadBlocks();
                                }),
                            child: const Text('Unblock'),
                          ),
                        ),
                    ]),
        ),
        const SizedBox(height: AppSpace.lg),
        SectionCard(
          title: 'Change Password',
          child: Column(children: [
            TextField(controller: _current, obscureText: true, autofillHints: const [AutofillHints.password], decoration: InputDecoration(labelText: tr('Current Password'))),
            const SizedBox(height: AppSpace.sm),
            TextField(controller: _next, obscureText: true, autofillHints: const [AutofillHints.newPassword], decoration: InputDecoration(labelText: tr('New Password'), helperText: tr('At least 8 characters'))),
            const SizedBox(height: AppSpace.md),
            Row(children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: _busy
                      ? null
                      : () => _run(() async {
                            final r = await api.put('/me/password', {'currentPassword': _current.text, 'newPassword': _next.text});
                            await auth.updateToken(r['token'] as String);
                            _current.clear();
                            _next.clear();
                            if (mounted) setState(() => _note = 'Password changed. Your other devices are signed out.');
                          }),
                  child: const Text('Change Password'),
                ),
              ),
              const SizedBox(width: AppSpace.sm),
              Expanded(
                child: OutlinedButton(
                  onPressed: _busy
                      ? null
                      : () async {
                          if (!await confirmDialog(context, 'Sign out on every device, including this one?', 'Sign Out')) return;
                          await _run(() async {
                            await api.post('/me/logout-all');
                            await auth.logout();
                          });
                        },
                  child: const Text('Sign Out Everywhere'),
                ),
              ),
            ]),
          ]),
        ),
        const SizedBox(height: AppSpace.lg),
        SectionCard(
          title: 'Download My Data',
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('A copy of your account, ratings, reviews, chat messages, lists and links to your videos.', style: sub),
            const SizedBox(height: AppSpace.sm),
            OutlinedButton(
              onPressed: _busy
                  ? null
                  : () => _run(() async {
                        final r = await api.get('/me/export');
                        final bytes = utf8.encode(const JsonEncoder.withIndent('  ').convert(r));
                        await SharePlus.instance.share(ShareParams(
                          files: [XFile.fromData(bytes, mimeType: 'application/json', name: 'reel-society-my-data.json')],
                          fileNameOverrides: const ['reel-society-my-data.json'],
                        ));
                      }),
              child: const Text('Download My Data'),
            ),
          ]),
        ),
        const SizedBox(height: AppSpace.lg),
        SectionCard(
          title: 'Delete Account',
          child: !_deleting
              ? Align(
                  alignment: Alignment.centerLeft,
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(foregroundColor: AppColors.danger, side: BorderSide(color: AppColors.danger)),
                    onPressed: () => setState(() => _deleting = true),
                    child: const Text('Delete My Account'),
                  ),
                )
              : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text("This can't be undone.", style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  const Text('Your account, picture, ratings, reviews, videos, chat messages, favorites and lists are deleted for good.'),
                  const SizedBox(height: 4),
                  Text(
                      'Movie nights you were part of stay in your clubs\' history, shown as "Former member". Clubs you lead pass to the member who joined earliest, and clubs where you\'re the only member are deleted.',
                      style: sub),
                  const SizedBox(height: AppSpace.sm),
                  TextField(controller: _deletePw, obscureText: true, decoration: InputDecoration(labelText: tr('Enter your password to confirm'))),
                  const SizedBox(height: AppSpace.sm),
                  Row(children: [
                    Expanded(child: OutlinedButton(onPressed: () => setState(() => _deleting = false), child: const Text('Cancel'))),
                    const SizedBox(width: AppSpace.sm),
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(backgroundColor: AppColors.danger, foregroundColor: Colors.white),
                        onPressed: _busy
                            ? null
                            : () {
                                final nav = Navigator.of(context);
                                _run(() async {
                                  await api.delete('/me', {'password': _deletePw.text});
                                  nav.popUntil((r) => r.isFirst);
                                  await auth.logout();
                                });
                              },
                        child: const Text('Delete for Good'),
                      ),
                    ),
                  ]),
                ]),
        ),
        const SizedBox(height: AppSpace.xl),
      ]),
    );
  }
}
