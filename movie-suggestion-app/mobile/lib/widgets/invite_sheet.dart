import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_config.dart';
import '../models/models.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import 'common.dart';
import '../util/session_logic.dart';
import 'club_art.dart';
import '../util/watch_modes.dart';

/// Invite friends with a link, like Discord: a QR code to scan in person, the link to
/// copy, and one-tap sharing to Messages (iPhone), Google Messages (Android), WhatsApp,
/// Messenger or anything else. Returns the club with its new link if the leader reset it.
Future<Group?> showInviteSheet(BuildContext context, Group group) => showModalBottomSheet<Group>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (_) => InviteSheet(group: group),
    );

class InviteSheet extends StatefulWidget {
  final Group group;

  const InviteSheet({super.key, required this.group});

  @override
  State<InviteSheet> createState() => _InviteSheetState();
}

class _InviteSheetState extends State<InviteSheet> {
  late Group _club = widget.group;
  bool _confirmNew = false;
  String _note = '';
  bool _changed = false;

  String get _url => inviteUrlFor(_club.inviteCode, _club.inviteUrl, AppConfig.apiOrigin);
  String get _message => inviteMessage(_club.name, _url);

  void _say(String text) {
    setState(() => _note = text);
    Future.delayed(const Duration(seconds: 3), () {
      if (mounted && _note == text) setState(() => _note = '');
    });
  }

  Future<void> _copy(String text, String done) async {
    await Clipboard.setData(ClipboardData(text: text));
    _say(done);
  }

  Future<void> _open(Uri uri, String app) async {
    var ok = false;
    try {
      ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {}
    if (!ok) {
      await Clipboard.setData(ClipboardData(text: _message));
      _say("Couldn't open $app, so the invite is copied. Paste it there.");
    }
  }

  Future<void> _more() async {
    try {
      await SharePlus.instance.share(ShareParams(text: _message, subject: tr('Join ${_club.name} on Reel Society')));
    } catch (_) {
      await _copy(_message, 'Invite message copied. Paste it anywhere.');
    }
  }

  Future<void> _newCode() async {
    try {
      final r = await context.read<ApiService>().newInviteCode(_club.id);
      setState(() {
        _club = _club.copyWith(inviteCode: r.code, inviteUrl: r.url);
        _confirmNew = false;
        _changed = true;
      });
      _say('New link ready. The old link no longer works.');
    } on ApiException catch (e) {
      _say(e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final links = shareLinks(_club.name, _url);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_changed ? _club : null);
      },
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(AppSpace.xl, AppSpace.sm, AppSpace.xl, AppSpace.lg),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            Center(
              child: Container(width: 40, height: 5, decoration: BoxDecoration(color: AppColors.surface3, borderRadius: BorderRadius.circular(3))),
            ),
            const SizedBox(height: AppSpace.md),
            Row(children: [
              ClubArt(_club.name, size: 44),
              const SizedBox(width: AppSpace.md),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Invite Friends', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                  Text('to ${_club.name}', style: TextStyle(color: AppColors.text2, fontSize: 13)),
                ]),
              ),
              IconButton(
                tooltip: tr('Close'),
                onPressed: () => Navigator.of(context).pop(_changed ? _club : null),
                icon: Icon(Icons.close, color: AppColors.text2),
              ),
            ]),
            const SizedBox(height: AppSpace.xl),
            Center(
              child: Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  boxShadow: const [BoxShadow(color: Color(0x33027AC3), blurRadius: 28, spreadRadius: 2)],
                ),
                padding: const EdgeInsets.all(16),
                child: QrImageView(
                  data: _url,
                  size: 196,
                  padding: EdgeInsets.zero,
                  backgroundColor: Colors.white,
                  errorCorrectionLevel: QrErrorCorrectLevel.M,
                  semanticsLabel: 'QR code for the ${_club.name} invite link',
                ),
              ),
            ),
            const SizedBox(height: AppSpace.md),
            Text('Scan with a phone camera to join', textAlign: TextAlign.center, style: TextStyle(color: AppColors.text3, fontSize: 13)),
            const SizedBox(height: AppSpace.lg),
            Container(
              padding: const EdgeInsets.fromLTRB(AppSpace.lg, 6, 6, 6),
              decoration: BoxDecoration(
                color: AppColors.bg,
                borderRadius: BorderRadius.circular(AppRadius.pill),
                border: Border.all(color: AppColors.border),
              ),
              child: Row(children: [
                Expanded(
                  child: Text(shortLink(_url), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                ),
                const SizedBox(width: AppSpace.sm),
                FilledButton.icon(
                  onPressed: () => _copy(_url, 'Link copied.'),
                  icon: const Icon(Icons.copy, size: 16),
                  label: const Text('Copy'),
                ),
              ]),
            ),
            const SizedBox(height: AppSpace.lg),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              _ShareButton(color: const Color(0xFF34C759), icon: Icons.sms_outlined, label: tr('Text'), onTap: () => _open(links['text']!, 'Messages')),
              _ShareButton(color: const Color(0xFF25D366), icon: Icons.chat_outlined, label: tr('WhatsApp'), onTap: () => _open(links['whatsapp']!, 'WhatsApp')),
              _ShareButton(color: const Color(0xFF0A7CFF), icon: Icons.forum_outlined, label: tr('Messenger'), onTap: () => _open(links['messenger']!, 'Messenger')),
              _ShareButton(icon: Icons.ios_share, label: tr('More'), onTap: _more),
            ]),
            const SizedBox(height: AppSpace.md),
            Text(_club.isLeader ? 'You approve each person who asks to join.' : 'The leader approves each person who asks to join.',
                textAlign: TextAlign.center, style: TextStyle(color: AppColors.text3, fontSize: 13)),
            if (_club.isLeader) ...[
              const SizedBox(height: AppSpace.xs),
              if (_confirmNew)
                Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, spacing: AppSpace.sm, children: [
                  Text('The current link stops working.', style: TextStyle(color: AppColors.text2, fontSize: 13)),
                  OutlinedButton(onPressed: _newCode, child: const Text('Make New Link')),
                  TextButton(onPressed: () => setState(() => _confirmNew = false), child: const Text('Keep It')),
                ])
              else
                Center(
                  child: TextButton.icon(
                    onPressed: () => setState(() => _confirmNew = true),
                    icon: const Icon(Icons.refresh, size: 18),
                    label: const Text('Reset Link'),
                  ),
                ),
            ],
            SizedBox(
              height: 22,
              child: Center(
                child: Semantics(
                  liveRegion: true,
                  child: Text(_note, textAlign: TextAlign.center, style: TextStyle(color: AppColors.success, fontSize: 13)),
                ),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

class _ShareButton extends StatelessWidget {
  final Color? color;
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _ShareButton({this.color, required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Column(children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(color: color ?? AppColors.surface3, shape: BoxShape.circle),
              child: Icon(icon, color: color == null ? AppColors.text : Colors.white, size: 24),
            ),
            const SizedBox(height: 6),
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
          ]),
        ),
      ),
    );
  }
}

/// Shows the club an invite opens and asks before sending the join request.
/// Returns a message to show, or null if the person closed it.
Future<String?> showJoinPreview(BuildContext context, String code) async {
  final api = context.read<ApiService>();
  late InvitePreview club;
  try {
    club = await api.getInvitePreview(code);
  } on ApiException catch (e) {
    return e.message;
  }
  if (!context.mounted) return null;
  return showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    backgroundColor: AppColors.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    builder: (ctx) => _JoinPreview(club: club),
  );
}

class _JoinPreview extends StatefulWidget {
  final InvitePreview club;

  const _JoinPreview({required this.club});

  @override
  State<_JoinPreview> createState() => _JoinPreviewState();
}

class _JoinPreviewState extends State<_JoinPreview> {
  bool _sending = false;
  String? _error;

  Future<void> _ask() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await context.read<ApiService>().joinGroup(widget.club.inviteCode);
      if (mounted) Navigator.pop(context, 'Request sent. ${widget.club.leader} will approve you.');
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.club;
    final t = Theme.of(context).textTheme;
    final members = '${c.memberCount} member${c.memberCount == 1 ? '' : 's'}';
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(AppSpace.xl, AppSpace.xl, AppSpace.xl, AppSpace.xl),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text("YOU'RE INVITED", style: TextStyle(color: AppColors.accentText, fontSize: 13, fontWeight: FontWeight.w800, letterSpacing: 1.2)),
          const SizedBox(height: AppSpace.md),
          ClubArt(c.name, size: 88),
          const SizedBox(height: AppSpace.md),
          Text(c.name, textAlign: TextAlign.center, style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: AppSpace.xs),
          Text('$members · led by ${c.leader} · ${watchModeInfo(c.watchModel).name}',
              textAlign: TextAlign.center, style: TextStyle(color: AppColors.text2)),
          const SizedBox(height: AppSpace.xs),
          Text(watchModeInfo(c.watchModel).description, textAlign: TextAlign.center, style: TextStyle(color: AppColors.text3)),
          if (c.movieTitle != null) ...[
            const SizedBox(height: AppSpace.md),
            Text('Watching now: ${c.movieTitle}', style: TextStyle(color: AppColors.text2)),
          ],
          const SizedBox(height: AppSpace.xl),
          if (c.isMember)
            Text("You're already in this club.", style: TextStyle(color: AppColors.text2))
          else if (c.isPending)
            Text('Your request is waiting for ${c.leader}.', style: TextStyle(color: AppColors.text2))
          else ...[
            ElevatedButton(
              onPressed: _sending ? null : _ask,
              style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(54)),
              child: Text(_sending ? 'Sending…' : 'Ask to Join'),
            ),
            const SizedBox(height: AppSpace.sm),
            Text("${c.leader} approves new members. You'll get a notification.",
                textAlign: TextAlign.center, style: TextStyle(color: AppColors.text3, fontSize: 13)),
          ],
          if (_error != null) ...[
            const SizedBox(height: AppSpace.sm),
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: AppColors.danger)),
          ],
        ]),
      ),
    );
  }
}

/// Opening a guest pass: whose movie night it is, then joining just that night.
/// Returns the movie night's id once joined.
Future<int?> showGuestPassPreview(BuildContext context, String code) async {
  final api = context.read<ApiService>();
  Map<String, dynamic> pass;
  try {
    pass = Map<String, dynamic>.from(await api.get('/guest/${Uri.encodeComponent(code)}'));
  } on ApiException catch (e) {
    if (context.mounted) showMessage(context, e.message);
    return null;
  }
  if (pass['status'] == 'joined') return pass['session_id'] as int;
  if (!context.mounted) return null;
  final go = await showModalBottomSheet<bool>(
    context: context,
    backgroundColor: AppColors.surface,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(AppSpace.lg),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('GUEST PASS', style: TextStyle(color: AppColors.highlight, fontWeight: FontWeight.w800, letterSpacing: 2, fontSize: 12)),
          const SizedBox(height: 4),
          Text("${pass['club']}'s Movie Night", style: AppColors.current.displayStyle(28)),
          const SizedBox(height: AppSpace.sm),
          Text(
            '${pass['invited_by'] != null ? '${pass['invited_by']} invited you' : 'You were invited'}'
            '${pass['movie_title'] != null ? ' to watch ${pass['movie_title']}' : ' to their next movie night'}. '
            'You can watch, review and join the discussion for this one night, without joining the club.',
            style: TextStyle(color: AppColors.text2),
          ),
          const SizedBox(height: AppSpace.lg),
          if (pass['status'] == 'expired')
            const ErrorBanner('This guest pass has been used or has expired. Ask for a new one.')
          else
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, true),
              style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              child: const Text('Join This Movie Night'),
            ),
        ]),
      ),
    ),
  );
  if (go != true) return null;
  try {
    final r = await api.post('/guest/${Uri.encodeComponent(code)}');
    return r['session_id'] as int;
  } on ApiException catch (e) {
    if (context.mounted) showMessage(context, e.message);
    return null;
  }
}
