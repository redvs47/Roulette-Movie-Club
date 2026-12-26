import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../util/genres.dart';
import 'avatar.dart';
import 'common.dart';
import 'movie_search_sheet.dart';

/// Picture, favorite movie and director of all time, favorite genres and genres
/// to avoid. Used right after sign-up and on the Profile. Every change saves at once.
class TastesEditor extends StatefulWidget {
  const TastesEditor({super.key});

  @override
  State<TastesEditor> createState() => _TastesEditorState();
}

class _TastesEditorState extends State<TastesEditor> {
  bool _busy = false;
  String? _error;

  Future<void> _save(Future<User Function(User)> Function() run) async {
    final auth = context.read<AuthService>();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final change = await run();
      final u = auth.user;
      if (u != null) await auth.updateUser(change(u));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _tastes(Map<String, dynamic> patch) => _save(() async {
        final r = await context.read<ApiService>().put('/me/tastes', patch);
        return (User u) => u.copyWithRaw({'all_time': r});
      });

  Future<void> _avatar(Future<dynamic> Function(ApiService api) run) => _save(() async {
        final r = await run(context.read<ApiService>());
        return (User u) => u.copyWithRaw({'avatar': r is Map ? r['avatar'] : null});
      });

  Future<void> _pickPhoto() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 800, maxHeight: 800, imageQuality: 85);
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (bytes.length > 3 * 1024 * 1024) {
      setState(() => _error = 'Pick a picture under 3 MB');
      return;
    }
    final name = file.name.isEmpty ? 'photo.jpg' : file.name;
    await _avatar((api) => api.uploadImage('/me/avatar', 'photo', bytes, name));
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthService>().user;
    if (user == null) return const SizedBox.shrink();
    final at = user.allTime;
    final movie = at['movie'] is Map ? Map<String, dynamic>.from(at['movie']) : null;
    final director = at['director'] is Map ? Map<String, dynamic>.from(at['director']) : null;
    final fav = intList(at['favorite_genres']);
    final avoid = intList(at['avoid_genres']);
    final avatar = user.avatar;
    final head = TextStyle(color: AppColors.text, fontWeight: FontWeight.w800, fontSize: 16);
    final note = TextStyle(color: AppColors.text2, fontSize: 13);

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (_error != null) ...[ErrorBanner(_error!), const SizedBox(height: AppSpace.md)],
      Text('Profile Picture', style: head),
      const SizedBox(height: AppSpace.sm),
      Row(children: [
        AvatarView(avatar: avatar, name: user.name, size: 64),
        const SizedBox(width: AppSpace.md),
        Expanded(
          child: Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton(onPressed: _busy ? null : _pickPhoto, child: const Text('Upload a Photo')),
            if (avatar != null)
              TextButton(onPressed: _busy ? null : () => _avatar((api) => api.delete('/me/avatar')), child: const Text('Remove')),
          ]),
        ),
      ]),
      const SizedBox(height: AppSpace.sm),
      Text('Or pick a movie avatar:', style: note),
      const SizedBox(height: AppSpace.sm),
      AvatarChoices(
        value: avatar != null && avatar['kind'] == 'preset' ? avatar['id'] as String? : null,
        onPick: (id) => _avatar((api) => api.put('/me/avatar', {'preset': id})),
      ),
      Divider(color: AppColors.border, height: AppSpace.xl),
      Text('Favorite Movie of All Time', style: head),
      const SizedBox(height: AppSpace.sm),
      movie == null
          ? OutlinedButton.icon(
              icon: const Icon(Icons.search),
              label: const Text('Pick Your Favorite Movie'),
              onPressed: _busy
                  ? null
                  : () async {
                      final m = await MovieSearchSheet.show(context, hint: 'Search for your favorite movie');
                      if (m != null) {
                        await _tastes({
                          'movie': {'tmdb_id': m.tmdbId, 'title': m.title, 'poster_path': m.posterPath, 'release_year': m.releaseYear}
                        });
                      }
                    },
            )
          : Row(children: [
              Poster(path: movie['poster_path'] as String?, title: '${movie['title']}', width: 44, size: 'w92'),
              const SizedBox(width: AppSpace.md),
              Expanded(child: Text('${movie['title']}${movie['release_year'] != null ? ' (${movie['release_year']})' : ''}', style: head)),
              TextButton(onPressed: _busy ? null : () => _tastes({'movie': null}), child: const Text('Change')),
            ]),
      Divider(color: AppColors.border, height: AppSpace.xl),
      Text('Favorite Director of All Time', style: head),
      const SizedBox(height: AppSpace.sm),
      director == null
          ? OutlinedButton.icon(
              icon: const Icon(Icons.search),
              label: const Text('Pick Your Favorite Director'),
              onPressed: _busy
                  ? null
                  : () async {
                      final d = await DirectorSearchSheet.show(context);
                      if (d != null) await _tastes({'director': {'id': d.$1, 'name': d.$2}});
                    },
            )
          : Row(children: [
              Expanded(child: Text('${director['name']}', style: head)),
              TextButton(onPressed: _busy ? null : () => _tastes({'director': null}), child: const Text('Change')),
            ]),
      Divider(color: AppColors.border, height: AppSpace.xl),
      Text('Favorite Genres', style: head),
      Text('Pick up to 3. Your clubs see these when choosing a themed month.', style: note),
      const SizedBox(height: AppSpace.sm),
      GenreChips(picked: fav, disabled: avoid, max: 3, onToggle: (id) => _tastes({'favoriteGenres': toggleLimited(fav, id, 3)})),
      Divider(color: AppColors.border, height: AppSpace.xl),
      Text('Genres to Avoid', style: head),
      Text("Pick up to 5. If the wheel lands on one, you get a heads-up. Your club's pick still stands.", style: note),
      const SizedBox(height: AppSpace.sm),
      GenreChips(picked: avoid, disabled: fav, max: 5, onToggle: (id) => _tastes({'avoidGenres': toggleLimited(avoid, id, 5)})),
    ]);
  }
}

class GenreChips extends StatelessWidget {
  final List<int> picked;
  final List<int> disabled;
  final int max;
  final ValueChanged<int> onToggle;
  const GenreChips({super.key, required this.picked, this.disabled = const [], required this.max, required this.onToggle});

  @override
  Widget build(BuildContext context) {
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (final g in genres)
        FilterChip(
          label: Text(g.$2),
          selected: picked.contains(g.$1),
          onSelected: disabled.contains(g.$1) || (!picked.contains(g.$1) && picked.length >= max) ? null : (_) => onToggle(g.$1),
          materialTapTargetSize: MaterialTapTargetSize.padded,
        ),
    ]);
  }
}

/// Whether clubmates see your username (the default) or your own name
class NameSetting extends StatefulWidget {
  const NameSetting({super.key});

  @override
  State<NameSetting> createState() => _NameSettingState();
}

class _NameSettingState extends State<NameSetting> {
  late final TextEditingController _name;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _name = TextEditingController(text: context.read<AuthService>().user?.realName ?? '');
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _save(bool show) async {
    final auth = context.read<AuthService>();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final r = await context.read<ApiService>().put('/me/name', {'realName': _name.text, 'showRealName': show});
      final u = auth.user;
      if (u != null) await auth.updateUser(u.copyWithRaw(Map<String, dynamic>.from(r)));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final u = context.watch<AuthService>().user!;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('How Clubmates See You', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w800, fontSize: 16)),
      if (_error != null) ErrorBanner(_error!),
      ChoiceTile(
        selected: !u.showRealName,
        onTap: _busy ? null : () => _save(false),
        title: 'Username',
        subtitle: u.username,
      ),
      ChoiceTile(
        selected: u.showRealName,
        onTap: _busy || _name.text.trim().isEmpty ? null : () => _save(true),
        title: 'Your name',
        subtitle: u.realName.isEmpty ? null : u.realName,
      ),
      Row(children: [
        Expanded(
          child: TextField(
            controller: _name,
            maxLength: 40,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(labelText: tr('Your Name'), helperText: tr('Only shown if you pick it above')),
          ),
        ),
        const SizedBox(width: AppSpace.sm),
        TextButton(onPressed: _busy || _name.text == u.realName ? null : () => _save(u.showRealName && _name.text.trim().isNotEmpty), child: const Text('Save')),
      ]),
    ]);
  }
}

/// One choice in a list of choices, with a check mark on the picked one
class ChoiceTile extends StatelessWidget {
  final bool selected;
  final VoidCallback? onTap;
  final String title;
  final String? subtitle;
  const ChoiceTile({super.key, required this.selected, required this.onTap, required this.title, this.subtitle});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      selected: selected,
      inMutuallyExclusiveGroup: true,
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        minTileHeight: 52,
        enabled: onTap != null || selected,
        onTap: onTap,
        leading: Icon(selected ? Icons.radio_button_checked : Icons.radio_button_unchecked, color: selected ? AppColors.accent : AppColors.text3),
        title: Text(title),
        subtitle: subtitle == null ? null : Text(subtitle!),
      ),
    );
  }
}
