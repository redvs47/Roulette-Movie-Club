import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/api_service.dart';
import 'common.dart';

class CalendarButtons extends StatelessWidget {
  final int sessionId;

  const CalendarButtons({super.key, required this.sessionId});

  Future<void> _open(BuildContext context, Future<String> Function() getUrl) async {
    try {
      final url = await getUrl();
      final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      if (!ok && context.mounted) showMessage(context, 'No app on this phone can open that calendar link.');
    } on ApiException catch (e) {
      if (context.mounted) showMessage(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<ApiService>();
    return SectionCard(
      title: 'Add to Calendar',
      subtitle: 'Includes the runtime, where to stream it and a link back here.',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          OutlinedButton.icon(
            icon: const Icon(Icons.event),
            label: const Text('Google Calendar'),
            onPressed: () => _open(context, () => api.googleCalendarUrl(sessionId)),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            icon: const Icon(Icons.calendar_month),
            label: const Text('Apple Calendar'),
            onPressed: () => _open(context, () async => (await api.appleCalendarUrls(sessionId)).$1),
          ),
          const SizedBox(height: 8),
          TextButton(
            onPressed: () => _open(context, () async => (await api.appleCalendarUrls(sessionId)).$2),
            child: const Text('Open .ics File'),
          ),
        ],
      ),
    );
  }
}
