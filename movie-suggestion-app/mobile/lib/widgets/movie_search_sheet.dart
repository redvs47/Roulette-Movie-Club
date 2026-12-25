import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';

/// Bottom sheet with TMDB autocomplete. Pops with the chosen [MovieResult].
class MovieSearchSheet extends StatefulWidget {
  const MovieSearchSheet({super.key});

  static Future<MovieResult?> show(BuildContext context) => showModalBottomSheet<MovieResult>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (_) => const FractionallySizedBox(heightFactor: 0.9, child: MovieSearchSheet()),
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
              hintText: 'Search for a movie to suggest',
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
                      style: const TextStyle(color: AppColors.text2),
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
