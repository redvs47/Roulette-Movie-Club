/// The two ways a club can watch, with the line shown under each name.
class WatchModeInfo {
  final String id;
  final String name;
  final String description;
  const WatchModeInfo(this.id, this.name, this.description);
}

const watchModes = [
  WatchModeInfo('solo', 'Solo Mode',
      'Everyone watches on their own time before the deadline, which suits busy schedules and friends who live far apart.'),
  WatchModeInfo('party', 'Party Mode',
      'The club votes on one time and watches together, in person or online, like a real movie night.'),
];

WatchModeInfo watchModeInfo(String? id) => watchModes.firstWhere((m) => m.id == id, orElse: () => watchModes.first);
