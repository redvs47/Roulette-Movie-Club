import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import 'night_extras.dart';
import 'reviews_sheet.dart';
import '../util/session_logic.dart';
import 'common.dart';
import 'review_recorder.dart' show localVideoSeconds;
import 'video_source.dart';
import 'video_player_widget.dart';

/// Reviews plus an iMessage-style group thread, unlocked by your own review
class ChatView extends StatefulWidget {
  final MovieSession session;
  final bool unlocked;
  final bool canReview;
  final bool needsWatchFirst;
  final VoidCallback onGoReview;

  const ChatView(
      {super.key, required this.session, required this.unlocked, required this.canReview, this.needsWatchFirst = false, required this.onGoReview});

  @override
  State<ChatView> createState() => _ChatViewState();
}

class _ChatViewState extends State<ChatView> {
  final _messages = <ChatMessage>[];
  final _text = TextEditingController();
  final _scroll = ScrollController();
  final _picker = ImagePicker();
  Timer? _poll;
  int _lastId = 0;
  int _reviewCount = 0;
  bool _sending = false;

  ApiService get _api => context.read<ApiService>();

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void didUpdateWidget(covariant ChatView old) {
    super.didUpdateWidget(old);
    if (!old.unlocked && widget.unlocked) _start();
  }

  void _start() {
    _poll?.cancel();
    if (!widget.unlocked) {
      _api.getReviews(widget.session.id).then((r) {
        if (mounted) setState(() => _reviewCount = r.reviewCount);
      }).catchError((_) {});
      return;
    }
    _load();
    _poll = Timer.periodic(const Duration(seconds: 4), (_) => _load());
  }

  @override
  void dispose() {
    _poll?.cancel();
    _text.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final (_, fresh) = await _api.getChat(widget.session.id, after: _lastId);
      if (!mounted || fresh.isEmpty) return;
      setState(() {
        for (final m in fresh) {
          if (!_messages.any((x) => x.id == m.id)) _messages.add(m);
        }
        _lastId = _messages.last.id;
      });
      _toBottom();
    } catch (_) {
      // the next poll retries
    }
  }

  void _toBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scroll.hasClients) return;
      if (MediaQuery.of(context).disableAnimations) {
        _scroll.jumpTo(_scroll.position.maxScrollExtent);
      } else {
        _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
      }
    });
  }

  void _add(ChatMessage m) {
    setState(() {
      _messages.add(m);
      if (m.id > _lastId) _lastId = m.id;
    });
    _toBottom();
  }

  Future<void> _sendText() async {
    final text = _text.text.trim();
    if (text.isEmpty) return;
    setState(() => _sending = true);
    try {
      _add(await _api.sendChatText(widget.session.id, text));
      _text.clear();
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _sendVideo() async {
    final source = await VideoSource.ask(context);
    if (source == null || !mounted) return;
    final file = await VideoSource.pick(context, source, picker: _picker);
    if (file == null || !mounted) return;
    final seconds = await localVideoSeconds(file.path);
    if (seconds != null && seconds > maxReviewSeconds + 1) {
      if (mounted) showMessage(context, 'Videos can be up to 3 minutes.');
      return;
    }
    setState(() => _sending = true);
    try {
      _add(await _api.sendChatVideo(widget.session.id, file.path, durationSeconds: seconds));
    } on ApiException catch (e) {
      if (mounted) showMessage(context, e.message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.unlocked) {
      return EmptyState(
        icon: Icons.lock_outline,
        title: 'Reviews and Chat Are Locked',
        message: '${_reviewCount > 0 ? '${tr('$_reviewCount review${_reviewCount == 1 ? ' is' : 's are'} waiting.')} ' : ''}'
            '${tr(widget.needsWatchFirst ? "Once you watch it, mark it as watched and send in your video review. Then you can see everyone else's and join the discussion." : "Send in your video review to see everyone else's and join the discussion.")}',
        action: widget.canReview
            ? ElevatedButton(onPressed: widget.onGoReview, child: const Text('Record My Review'))
            : widget.needsWatchFirst
                ? OutlinedButton(onPressed: widget.onGoReview, child: const Text('Go to Mark as Watched'))
                : null,
      );
    }

    final me = context.read<AuthService>().user?.id;
    final closed = widget.session.status == 'closed';
    final loc = MaterialLocalizations.of(context);
    final isLeader = widget.session.isLeader;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(AppSpace.lg, AppSpace.sm, AppSpace.lg, 0),
          child: Row(children: [
            Expanded(
              child: OutlinedButton.icon(
                icon: const Icon(Icons.video_library_outlined),
                label: const Text('Video Reviews'),
                onPressed: () => showReviewsSheet(context, widget.session),
              ),
            ),
            const SizedBox(width: AppSpace.sm),
            Expanded(
              child: OutlinedButton.icon(
                icon: const Icon(Icons.local_fire_department_outlined),
                label: const Text('Hot Take'),
                onPressed: () => showModalBottomSheet(
                  context: context,
                  isScrollControlled: true,
                  useSafeArea: true,
                  builder: (_) => SingleChildScrollView(padding: const EdgeInsets.all(AppSpace.lg), child: HotTakeCard(session: widget.session)),
                ),
              ),
            ),
          ]),
        ),
        Expanded(
          child: _messages.isEmpty
              ? Center(child: Text('No messages yet. Say something about the movie.', style: TextStyle(color: AppColors.text2)))
              : ListView.builder(
                  controller: _scroll,
                  padding: const EdgeInsets.all(AppSpace.lg),
                  itemCount: _messages.length,
                  itemBuilder: (_, i) {
                    final m = _messages[i];
                    final mine = m.userId == me;
                    final day = DateTime(m.createdAt.year, m.createdAt.month, m.createdAt.day);
                    final prev = i == 0 ? null : _messages[i - 1].createdAt;
                    final showDay = prev == null || DateTime(prev.year, prev.month, prev.day) != day;
                    return Column(
                      crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                      children: [
                        if (showDay)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: AppSpace.sm),
                            child: Center(child: Text(loc.formatMediumDate(day), style: TextStyle(color: AppColors.text3, fontSize: 12))),
                          ),
                        if (!mine)
                          Padding(
                            padding: const EdgeInsets.only(left: AppSpace.md, bottom: 2),
                            child: Text(m.username, style: TextStyle(color: AppColors.text3, fontSize: 12)),
                          ),
                        if (m.isReview)
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: AppSpace.md, vertical: 2),
                            child: Text('Video Review', style: TextStyle(color: AppColors.accentText, fontSize: 12, fontWeight: FontWeight.w800)),
                          ),
                        GestureDetector(
                          onLongPress: m.isReview
                              ? null
                              : () => showPostActions(
                                    context,
                                    kind: 'chat',
                                    id: m.id,
                                    authorId: m.userId,
                                    authorName: m.username,
                                    isLeader: isLeader,
                                    onRemove: () async {
                                      await _api.delete('/sessions/${widget.session.id}/chat/${m.id}');
                                      if (mounted) setState(() => _messages.removeWhere((x) => x.id == m.id));
                                    },
                                    onChanged: () {
                                      setState(() {
                                        _messages.clear();
                                        _lastId = 0;
                                      });
                                      _load();
                                    },
                                  ),
                          child: Semantics(
                            hint: m.isReview ? null : 'Long press for options',
                            child: _Bubble(message: m, mine: mine),
                          ),
                        ),
                        const SizedBox(height: AppSpace.sm),
                      ],
                    );
                  },
                ),
        ),
        const Divider(),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(AppSpace.sm),
            child: closed
                ? Padding(padding: const EdgeInsets.all(AppSpace.sm), child: Text('This movie night is closed.', style: TextStyle(color: AppColors.text2)))
                : Row(children: [
                    IconButton(tooltip: tr('Send a Video'), onPressed: _sending ? null : _sendVideo, icon: const Icon(Icons.movie_creation_outlined)),
                    Expanded(
                      child: TextField(
                        controller: _text,
                        minLines: 1,
                        maxLines: 4,
                        maxLength: 2000,
                        textCapitalization: TextCapitalization.sentences,
                        decoration: InputDecoration(
                          hintText: tr('Message'),
                          counterText: '',
                          isDense: true,
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.pill), borderSide: BorderSide.none),
                          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.pill), borderSide: BorderSide.none),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(AppRadius.pill),
                            borderSide: BorderSide(color: AppColors.accentText),
                          ),
                        ),
                        onSubmitted: (_) => _sendText(),
                      ),
                    ),
                    const SizedBox(width: AppSpace.xs),
                    IconButton.filled(
                      tooltip: tr('Send'),
                      style: IconButton.styleFrom(backgroundColor: AppColors.accent),
                      onPressed: _sending ? null : _sendText,
                      icon: const Icon(Icons.arrow_upward, color: Colors.white),
                    ),
                  ]),
          ),
        ),
      ],
    );
  }
}

class _Bubble extends StatelessWidget {
  final ChatMessage message;
  final bool mine;

  const _Bubble({required this.message, required this.mine});

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.only(
      topLeft: const Radius.circular(20),
      topRight: const Radius.circular(20),
      bottomLeft: Radius.circular(mine ? 20 : 6),
      bottomRight: Radius.circular(mine ? 6 : 20),
    );
    final maxWidth = MediaQuery.of(context).size.width * 0.75;
    if (message.isVideo && message.videoUrl != null) {
      return Container(
        constraints: BoxConstraints(maxWidth: maxWidth > 280 ? 280 : maxWidth),
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: mine ? AppColors.accent : AppColors.surface2, borderRadius: radius),
        child: VideoPlayerWidget(videoUrl: ApiService.mediaUrl(message.videoUrl!)),
      );
    }
    return Container(
      constraints: BoxConstraints(maxWidth: maxWidth),
      padding: const EdgeInsets.symmetric(horizontal: AppSpace.lg, vertical: AppSpace.sm),
      decoration: BoxDecoration(color: mine ? AppColors.accent : AppColors.surface3, borderRadius: radius),
      child: Text(message.content ?? '', style: TextStyle(color: mine ? Colors.white : AppColors.text, fontSize: 16)),
    );
  }
}
