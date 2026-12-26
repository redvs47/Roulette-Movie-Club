import 'dart:async';
import 'dart:ui' show ImageFilter;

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
import 'review_recorder.dart' show localVideoSeconds, ReviewRecorder;
import 'video_source.dart';
import 'video_player_widget.dart';
import 'avatar.dart';
import 'voice_player.dart';

/// Reviews plus an iMessage-style group thread, unlocked by your own review
class ChatView extends StatefulWidget {
  final MovieSession session;
  final bool unlocked;
  final bool canReview;
  final bool needsWatchFirst;
  final VoidCallback onGoReview;
  final VoidCallback onReviewed;

  const ChatView(
      {super.key,
      required this.session,
      required this.unlocked,
      required this.canReview,
      this.needsWatchFirst = false,
      required this.onGoReview,
      required this.onReviewed});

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
      // The chat stays blurred until you've seen the movie and sent your video review,
      // which then becomes your first message in it. The server sends no messages
      // while it's locked, so what's behind the blur is only shapes.
      final waiting = _reviewCount > 0 ? '${tr('$_reviewCount review${_reviewCount == 1 ? ' is' : 's are'} waiting.')} ' : '';
      return Stack(children: [
        const Positioned.fill(child: _BlurredChat()),
        Positioned.fill(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(AppSpace.lg),
            child: Container(
              padding: const EdgeInsets.all(AppSpace.lg),
              decoration: BoxDecoration(color: AppColors.surface.withValues(alpha: 0.94), borderRadius: BorderRadius.circular(20)),
              child: Column(children: [
                Icon(Icons.lock_outline, size: 36, color: AppColors.accentText),
                const SizedBox(height: AppSpace.sm),
                Text(widget.canReview ? 'Your Review Opens the Chat' : 'The Chat Opens After You Watch',
                    textAlign: TextAlign.center, style: TextStyle(color: AppColors.text, fontSize: 18, fontWeight: FontWeight.w800)),
                const SizedBox(height: AppSpace.sm),
                Text(
                  waiting +
                      tr(widget.canReview
                          ? "Record a video or voice review. It's your first message in the chat, and then you can hear everyone else's and talk about it."
                          : widget.needsWatchFirst
                              ? "Once you've watched it, tap I Watched It and send your video or voice review to open the chat."
                              : 'The chat opens once the movie is picked and you have watched it.'),
                  textAlign: TextAlign.center,
                  style: TextStyle(color: AppColors.text2),
                ),
                const SizedBox(height: AppSpace.lg),
                if (widget.canReview)
                  ReviewRecorder(sessionId: widget.session.id, onSubmitted: widget.onReviewed)
                else if (widget.needsWatchFirst)
                  ElevatedButton.icon(
                    icon: const Icon(Icons.check),
                    label: const Text('I Watched It'),
                    onPressed: () async {
                      try {
                        await _api.markWatched(widget.session.id);
                        widget.onReviewed();
                      } on ApiException catch (e) {
                        if (context.mounted) showMessage(context, e.message);
                      }
                    },
                  ),
              ]),
            ),
          ),
        ),
      ]);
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
                        if (!mine && !m.isReview)
                          Padding(
                            padding: const EdgeInsets.only(left: AppSpace.md, bottom: 2),
                            child: Text(m.username, style: TextStyle(color: AppColors.text3, fontSize: 12)),
                          ),
                        GestureDetector(
                          onLongPress: m.isReview
                              ? (m.reviewId == null ? null : () => _reviewActions(m, isLeader))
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
                            hint: tr('Long press for options'),
                            child: m.isReview ? _ReviewBubble(message: m, mine: mine) : _Bubble(message: m, mine: mine),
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

  Future<void> _reviewActions(ChatMessage m, bool isLeader) => showPostActions(
        context,
        kind: 'review',
        id: m.reviewId!,
        authorId: m.userId,
        authorName: m.username,
        isLeader: isLeader,
        ownAction: (
          (m.captions ?? '').isEmpty ? tr('Add Captions') : tr('Edit Captions'),
          Icons.closed_caption_outlined,
          () async {
            if (await editReviewCaptions(context, widget.session.id, m.reviewId!, m.captions) && mounted) _reloadAll();
          },
        ),
        onRemove: () async {
          await _api.delete('/sessions/${widget.session.id}/reviews/${m.reviewId}');
          _reloadAll();
        },
        onChanged: _reloadAll,
      );

  void _reloadAll() {
    if (!mounted) return;
    setState(() {
      _messages.clear();
      _lastId = 0;
    });
    _load();
  }
}

/// Bubble shapes behind the blur on a locked chat. No real messages.
class _BlurredChat extends StatelessWidget {
  const _BlurredChat();

  @override
  Widget build(BuildContext context) {
    Widget bubble(double w, double h, bool right, {bool video = false}) => Align(
          alignment: right ? Alignment.centerRight : Alignment.centerLeft,
          child: Container(
            width: w,
            height: h,
            margin: const EdgeInsets.symmetric(vertical: 6, horizontal: AppSpace.lg),
            decoration: BoxDecoration(
              color: right ? AppColors.accent : AppColors.surface2,
              borderRadius: BorderRadius.circular(video ? 22 : 18),
            ),
          ),
        );
    return ExcludeSemantics(
      child: ClipRect(
        child: ImageFiltered(
          imageFilter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
          child: ListView(physics: const NeverScrollableScrollPhysics(), children: [
            bubble(190, 250, false, video: true),
            bubble(160, 40, false),
            bubble(210, 60, true),
            bubble(190, 250, true, video: true),
            bubble(120, 40, false),
            bubble(230, 40, true),
          ]),
        ),
      ),
    );
  }
}

/// A video review, right in the chat like a video message: the person's picture and
/// name on top, and it plays where it is, with captions.
class _ReviewBubble extends StatelessWidget {
  final ChatMessage message;
  final bool mine;
  const _ReviewBubble({required this.message, required this.mine});

  @override
  Widget build(BuildContext context) {
    final width = (MediaQuery.of(context).size.width * (message.isVoice ? 0.78 : 0.66)).clamp(180.0, message.isVoice ? 320.0 : 260.0);
    return Container(
      width: width,
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: mine ? AppColors.accent : AppColors.surface2,
        borderRadius: BorderRadius.circular(22),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(6, 2, 6, 8),
          child: Row(children: [
            AvatarView(avatar: message.avatar, name: message.username, size: 26),
            const SizedBox(width: AppSpace.sm),
            Expanded(
              child: Text(mine ? (message.isVoice ? 'Your Voice Review' : 'Your Video Review') : message.username,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: mine ? AppColors.onAccent : AppColors.text, fontWeight: FontWeight.w800, fontSize: 14)),
            ),
            Icon(message.isVoice ? Icons.mic : Icons.videocam, size: 16, color: mine ? AppColors.onAccent : AppColors.accentText),
          ]),
        ),
        if (message.isVoice && message.videoUrl != null)
          VoicePlayer(
            url: ApiService.mediaUrl(message.videoUrl!),
            captions: message.captions,
            label: mine ? tr('your voice review') : tr("${message.username}'s voice review"),
          )
        else
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: message.videoUrl == null
                ? AspectRatio(aspectRatio: 3 / 4, child: ColoredBox(color: AppColors.surface3))
                : VideoPlayerWidget(
                    videoUrl: ApiService.mediaUrl(message.videoUrl!),
                    aspectRatio: 3 / 4,
                    captions: message.captions,
                    label: mine ? 'Your video review' : "${message.username}'s video review",
                  ),
          ),
        if (message.captionsStatus == 'pending')
          Padding(
            padding: const EdgeInsets.fromLTRB(6, 6, 6, 0),
            child: Text('Captions on the way', style: TextStyle(color: mine ? AppColors.onAccent : AppColors.text2, fontSize: 12)),
          ),
      ]),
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
