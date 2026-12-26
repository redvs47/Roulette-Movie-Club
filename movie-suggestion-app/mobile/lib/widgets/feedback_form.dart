import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../config/app_config.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';

/// Send Feedback: a bug or an idea, with an optional screenshot. The app version
/// and phone type are attached so problems are easier to track down.
class FeedbackForm extends StatefulWidget {
  const FeedbackForm({super.key});

  @override
  State<FeedbackForm> createState() => _FeedbackFormState();
}

class _FeedbackFormState extends State<FeedbackForm> {
  String _kind = 'bug';
  final _message = TextEditingController();
  XFile? _shot;
  bool _busy = false;
  String? _error;
  String? _note;

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  String get _device => kIsWeb ? 'web' : Platform.operatingSystem;

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _error = null;
      _note = null;
    });
    final api = context.read<ApiService>();
    final fields = {'kind': _kind, 'message': _message.text, 'appVersion': '${AppConfig.appVersion} (phone)', 'device': _device};
    try {
      if (_shot != null) {
        await api.uploadImage('/feedback', 'screenshot', await _shot!.readAsBytes(), _shot!.name.isEmpty ? 'screenshot.jpg' : _shot!.name, fields);
      } else {
        await api.postForm('/feedback', fields);
      }
      _message.clear();
      setState(() {
        _shot = null;
        _note = 'Thanks! Your feedback was sent.';
      });
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SegmentedButton<String>(
        segments: const [
          ButtonSegment(value: 'bug', label: Text("Something's Wrong")),
          ButtonSegment(value: 'idea', label: Text('I Have an Idea')),
        ],
        selected: {_kind},
        onSelectionChanged: (s) => setState(() => _kind = s.first),
      ),
      const SizedBox(height: AppSpace.sm),
      TextField(
        controller: _message,
        minLines: 3,
        maxLines: 6,
        maxLength: 4000,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: tr(_kind == 'bug' ? 'What happened?' : "What's your idea?")),
      ),
      Row(children: [
        OutlinedButton.icon(
          icon: const Icon(Icons.image_outlined),
          label: Text(_shot == null ? 'Add a Screenshot' : 'Change Screenshot'),
          onPressed: () async {
            final f = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1600, imageQuality: 85);
            if (f != null) setState(() => _shot = f);
          },
        ),
        if (_shot != null) ...[const SizedBox(width: 8), Expanded(child: Text(_shot!.name, overflow: TextOverflow.ellipsis, style: TextStyle(color: AppColors.text2)))],
      ]),
      const SizedBox(height: 4),
      Text('The app version and your phone type are sent along with it.', style: TextStyle(color: AppColors.text3, fontSize: 12)),
      if (_error != null) ...[const SizedBox(height: AppSpace.sm), ErrorBanner(_error!)],
      if (_note != null) ...[const SizedBox(height: AppSpace.sm), Text(_note!, style: TextStyle(color: AppColors.success))],
      const SizedBox(height: AppSpace.sm),
      ElevatedButton(onPressed: _busy || _message.text.trim().length < 3 ? null : _send, child: const Text('Send Feedback')),
    ]);
  }
}
