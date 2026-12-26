import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';

/// Bottom sheet with TMDB autocomplete. Pops with the chosen [MovieResult].
class MovieSearchSheet extends StatefulWidget {
  final String hint;
  const MovieSearchSheet({super.key, this.hint = 'Search for a movie to suggest'});

  static Future<MovieResult?> show(BuildContext context, {String hint = 'Search for a movie to suggest'}) =>
      showModalBottomSheet<MovieResult>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (_) => FractionallySizedBox(heightFactor: 0.9, child: MovieSearchSheet(hint: hint)),
      );

  @override
  State<MovieSearchSheet> createState() => _MovieSearchSheetState();
}

class _MovieSearchSheetState extends State<MovieSearchSheet> {
  final _controller = TextEditingController();
  Timer? _debounce;
  List<MovieResult> _results = [];
  bool _loading = false;
  String? _error;
  int _requestId = 0;

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _onChanged(String q) {
    _debounce?.cancel();
    if (q.trim().length < 2) {
      setState(() {
        _results = [];
        _error = null;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () => _search(q.trim()));
  }

  Future<void> _search(String q) async {
    final id = ++_requestId;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await context.read<ApiService>().searchMovies(q);
      if (mounted && id == _requestId) setState(() => _results = results);
    } on ApiException catch (e) {
      if (mounted && id == _requestId) setState(() => _error = e.message);
    } finally {
      if (mounted && id == _requestId) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.lg, AppSpace.lg, 0),
      child: Column(
        children: [
          TextField(
            controller: _controller,
            autofocus: true,
            onChanged: _onChanged,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: widget.hint,
              prefixIcon: const Icon(Icons.search),
              suffixIcon: _loading
                  ? const Padding(padding: EdgeInsets.all(14), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)))
                  : null,
            ),
          ),
          const SizedBox(height: AppSpace.md),
          if (_error != null) ErrorBanner(_error!),
          Expanded(
            child: _results.isEmpty
                ? Center(
                    child: Text(
                      _controller.text.trim().length < 2 ? 'Type at least 2 letters' : (_loading ? '' : 'No movies found'),
                      style: TextStyle(color: AppColors.text2),
                    ),
                  )
                : ListView.separated(
                    itemCount: _results.length,
                    separatorBuilder: (_, __) => const SizedBox(height: AppSpace.xs),
                    itemBuilder: (_, i) {
                      final m = _results[i];
                      return ListTile(
                        contentPadding: const EdgeInsets.symmetric(horizontal: AppSpace.sm),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                        leading: Poster(path: m.posterPath, title: '', width: 40, size: 'w92'),
                        title: Text(m.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text([m.releaseYear, if (m.voteAverage != null && m.voteAverage! > 0) '★ ${m.voteAverage!.toStringAsFixed(1)}']
                            .whereType<String>()
                            .join(' · ')),
                        onTap: () => Navigator.pop(context, m),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

/// Bottom sheet that searches TMDB for directors. Pops with (id, name).
class DirectorSearchSheet extends StatefulWidget {
  const DirectorSearchSheet({super.key});

  static Future<(int, String)?> show(BuildContext context) => showModalBottomSheet<(int, String)>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (_) => const FractionallySizedBox(heightFactor: 0.9, child: DirectorSearchSheet()),
      );

  @override
  State<DirectorSearchSheet> createState() => _DirectorSearchSheetState();
}

class _DirectorSearchSheetState extends State<DirectorSearchSheet> {
  Timer? _debounce;
  List<Map<String, dynamic>> _results = [];
  String? _error;
  String _query = '';

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  void _onChanged(String q) {
    _query = q.trim();
    _debounce?.cancel();
    if (_query.length < 2) {
      setState(() => _results = []);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () async {
      try {
        final r = await context.read<ApiService>().get('/tmdb/directors', {'query': _query});
        if (mounted) setState(() => _results = (r as List).map((e) => Map<String, dynamic>.from(e)).toList());
      } on ApiException catch (e) {
        if (mounted) setState(() => _error = e.message);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.lg, AppSpace.lg, 0),
      child: Column(children: [
        TextField(
          autofocus: true,
          onChanged: _onChanged,
          decoration: InputDecoration(hintText: tr('Search for a director'), prefixIcon: const Icon(Icons.search)),
        ),
        const SizedBox(height: AppSpace.md),
        if (_error != null) ErrorBanner(_error!),
        Expanded(
          child: _results.isEmpty
              ? Center(child: Text(_query.length < 2 ? 'Type at least 2 letters' : 'No directors found', style: TextStyle(color: AppColors.text2)))
              : ListView(children: [
                  for (final d in _results)
                    ListTile(
                      title: Text('${d['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: (d['known_for'] as List? ?? []).isEmpty ? null : Text((d['known_for'] as List).join(', ')),
                      onTap: () => Navigator.pop(context, (int.parse('${d['id']}'), '${d['name']}')),
                    ),
                ]),
        ),
      ]),
    );
  }
}
