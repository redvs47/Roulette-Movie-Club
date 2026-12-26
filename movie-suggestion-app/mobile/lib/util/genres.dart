/// TMDB movie genres, the same list the server checks against
const genres = <(int, String)>[
  (28, 'Action'), (12, 'Adventure'), (16, 'Animation'), (35, 'Comedy'), (80, 'Crime'), (99, 'Documentary'),
  (18, 'Drama'), (10751, 'Family'), (14, 'Fantasy'), (36, 'History'), (27, 'Horror'), (10402, 'Music'),
  (9648, 'Mystery'), (10749, 'Romance'), (878, 'Science Fiction'), (53, 'Thriller'), (10752, 'War'), (37, 'Western'),
];

String genreName(int id) {
  for (final g in genres) {
    if (g.$1 == id) return g.$2;
  }
  return '';
}

/// Adds or removes an id from a picked list, never past max
List<int> toggleLimited(List<int> list, int id, int max) {
  if (list.contains(id)) return list.where((x) => x != id).toList();
  if (list.length >= max) return list;
  return [...list, id];
}

List<int> intList(dynamic v) => v is List ? v.map((e) => int.tryParse('$e') ?? 0).where((e) => e > 0).toList() : <int>[];
