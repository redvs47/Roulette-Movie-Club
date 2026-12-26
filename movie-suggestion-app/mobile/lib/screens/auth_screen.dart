import 'dart:math' as math;

import 'package:flutter/material.dart' hide Text;
import '../config/app_config.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:movie_suggestion_app/i18n/i18n.dart';
import 'package:movie_suggestion_app/i18n/text.dart';
import 'package:provider/provider.dart';

import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _username = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _register = false;
  bool _busy = false;
  bool _obscure = true;
  String? _error;

  @override
  void dispose() {
    _username.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final api = context.read<ApiService>();
    final auth = context.read<AuthService>();
    try {
      final (token, user) = _register
          ? await api.register(_username.text.trim(), _email.text.trim(), _password.text)
          : await api.login(_username.text.trim(), _password.text);
      auth.newAccount = _register;
      await auth.setAuth(token, user);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: Container(
        decoration: BoxDecoration(
          gradient: RadialGradient(
            center: Alignment.topCenter,
            radius: 1.2,
            colors: [AppColors.accentGlow, AppColors.bg],
            stops: const [0, 0.6],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpace.xl),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Center(child: BrandMark(size: 56)),
                      const SizedBox(height: AppSpace.lg),
                      Text('Reel Society', textAlign: TextAlign.center, style: t.titleLarge),
                      const SizedBox(height: AppSpace.xl),
                      Text(_register ? 'Create Your Account' : 'Welcome Back', textAlign: TextAlign.center, style: t.headlineSmall),
                      const SizedBox(height: AppSpace.xs),
                      Text(
                        _register ? 'Start a club, spin for a movie, trade video reviews.' : 'Log in to see what your club is watching.',
                        textAlign: TextAlign.center,
                        style: t.bodyMedium?.copyWith(color: AppColors.text2),
                      ),
                      const SizedBox(height: AppSpace.xl),
                      if (_error != null) ...[ErrorBanner(_error!), const SizedBox(height: AppSpace.lg)],
                      TextFormField(
                        controller: _username,
                        autofillHints: const [AutofillHints.username],
                        textInputAction: TextInputAction.next,
                        decoration: InputDecoration(labelText: tr(_register ? 'Username' : 'Username or Email')),
                        validator: (v) {
                          if (v == null || v.trim().isEmpty) return tr('Required');
                          if (_register && !RegExp(r'^[A-Za-z0-9_]{3,30}$').hasMatch(v.trim())) {
                            return tr('3 to 30 letters, numbers or underscores');
                          }
                          return null;
                        },
                      ),
                      if (_register) ...[
                        const SizedBox(height: AppSpace.md),
                        TextFormField(
                          controller: _email,
                          keyboardType: TextInputType.emailAddress,
                          autofillHints: const [AutofillHints.email],
                          textInputAction: TextInputAction.next,
                          decoration: InputDecoration(labelText: tr('Email')),
                          validator: (v) => v != null && RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(v.trim()) ? null : 'Enter a valid email',
                        ),
                      ],
                      const SizedBox(height: AppSpace.md),
                      TextFormField(
                        controller: _password,
                        obscureText: _obscure,
                        autofillHints: [_register ? AutofillHints.newPassword : AutofillHints.password],
                        onFieldSubmitted: (_) => _submit(),
                        decoration: InputDecoration(
                          labelText: tr('Password'),
                          helperText: _register ? tr('At least 8 characters, with a letter and a number') : null,
                          suffixIcon: IconButton(
                            tooltip: tr(_obscure ? 'Show Password' : 'Hide Password'),
                            icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                            onPressed: () => setState(() => _obscure = !_obscure),
                          ),
                        ),
                        validator: (v) {
                          if (v == null || v.isEmpty) return tr('Required');
                          if (_register && (v.length < 8 || !RegExp(r'[A-Za-z]').hasMatch(v) || !RegExp(r'\d').hasMatch(v))) {
                            return tr('At least 8 characters, with a letter and a number');
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: AppSpace.xl),
                      ElevatedButton(
                        onPressed: _busy ? null : _submit,
                        style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(56)),
                        child: _busy
                            ? SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: AppColors.onAccent))
                            : Text(_register ? 'Create Account' : 'Log In'),
                      ),
                      if (_register) ...[
                        const SizedBox(height: AppSpace.sm),
                        Text('By creating an account, you agree to the Terms and Community Rules and the Privacy Policy.',
                            textAlign: TextAlign.center, style: TextStyle(color: AppColors.text2, fontSize: 13)),
                        const LegalLinks(),
                      ],
                      const SizedBox(height: AppSpace.md),
                      TextButton(
                        onPressed: _busy ? null : () => setState(() {
                              _register = !_register;
                              _error = null;
                            }),
                        child: Text(_register ? 'Already have an account? Log in' : 'New here? Create an account'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Opens the Terms and the Privacy Policy in the browser
class LegalLinks extends StatelessWidget {
  const LegalLinks({super.key});

  @override
  Widget build(BuildContext context) => Wrap(alignment: WrapAlignment.center, children: [
        TextButton(
            onPressed: () => launchUrl(AppConfig.legalPage('terms', I18n.lang), mode: LaunchMode.externalApplication),
            child: const Text('Terms and Community Rules')),
        TextButton(
            onPressed: () => launchUrl(AppConfig.legalPage('privacy', I18n.lang), mode: LaunchMode.externalApplication),
            child: const Text('Privacy Policy')),
      ]);
}

/// The Reel Society mark: a classic spoked film reel in four colors, one per step
/// of a movie night (suggest, spin, watch, review), with film wound inside the
/// windows and a pointer on top, so it also reads as the wheel. Same drawing as frontend/public/logo.svg (a 512 grid, cropped to x 18..494, y 0..476).
class BrandMark extends StatelessWidget {
  final double size;

  const BrandMark({super.key, this.size = 28});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: tr('Reel Society logo'),
      child: SizedBox(width: size, height: size, child: CustomPaint(painter: _ReelPainter())),
    );
  }
}

class _ReelPainter extends CustomPainter {
  static const _colors = [Color(0xFFB8862F), Color(0xFF1F5F8B), Color(0xFFB5524F), Color(0xFF3F8F68)];

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 476;
    const deg = math.pi / 180;
    Offset o(double x, double y) => Offset((x - 18) * k, y * k);
    final center = o(256, 256);
    Paint ring(Color color, double width) => Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width * k;

    final reel = Rect.fromCircle(center: center, radius: 210 * k);
    for (var i = 0; i < 4; i++) {
      canvas.drawArc(reel, (-135 + 90 * i) * deg, math.pi / 2, true, Paint()..color = _colors[i]);
    }
    canvas.drawCircle(center, 209 * k, ring(const Color(0x3DFFFFFF), 3));

    final outer = Rect.fromCircle(center: center, radius: 176.4 * k);
    final inner = Rect.fromCircle(center: center, radius: 63.0 * k);
    final windows = Path()
      ..moveTo(o(180.8, 96.4).dx, o(180.8, 96.4).dy)
      ..arcTo(outer, -115.225 * deg, 50.451 * deg, false)
      ..quadraticBezierTo(o(344.2, 103.2).dx, o(344.2, 103.2).dy, o(336.9, 116.0).dx, o(336.9, 116.0).dy)
      ..lineTo(o(294.9, 188.7).dx, o(294.9, 188.7).dy)
      ..quadraticBezierTo(o(287.5, 201.4).dx, o(287.5, 201.4).dy, o(274.0, 195.6).dx, o(274.0, 195.6).dy)
      ..arcTo(inner, -73.369 * deg, -33.262 * deg, false)
      ..quadraticBezierTo(o(224.5, 201.4).dx, o(224.5, 201.4).dy, o(217.2, 188.7).dx, o(217.2, 188.7).dy)
      ..lineTo(o(175.2, 116.0).dx, o(175.2, 116.0).dy)
      ..quadraticBezierTo(o(167.8, 103.2).dx, o(167.8, 103.2).dy, o(180.8, 96.4).dx, o(180.8, 96.4).dy)
      ..close()
      ..moveTo(o(415.6, 180.8).dx, o(415.6, 180.8).dy)
      ..arcTo(outer, -25.225 * deg, 50.451 * deg, false)
      ..quadraticBezierTo(o(408.8, 344.2).dx, o(408.8, 344.2).dy, o(396.0, 336.9).dx, o(396.0, 336.9).dy)
      ..lineTo(o(323.3, 294.9).dx, o(323.3, 294.9).dy)
      ..quadraticBezierTo(o(310.6, 287.5).dx, o(310.6, 287.5).dy, o(316.4, 274.0).dx, o(316.4, 274.0).dy)
      ..arcTo(inner, 16.631 * deg, -33.262 * deg, false)
      ..quadraticBezierTo(o(310.6, 224.5).dx, o(310.6, 224.5).dy, o(323.3, 217.2).dx, o(323.3, 217.2).dy)
      ..lineTo(o(396.0, 175.2).dx, o(396.0, 175.2).dy)
      ..quadraticBezierTo(o(408.8, 167.8).dx, o(408.8, 167.8).dy, o(415.6, 180.8).dx, o(415.6, 180.8).dy)
      ..close()
      ..moveTo(o(331.2, 415.6).dx, o(331.2, 415.6).dy)
      ..arcTo(outer, 64.775 * deg, 50.451 * deg, false)
      ..quadraticBezierTo(o(167.8, 408.8).dx, o(167.8, 408.8).dy, o(175.2, 396.0).dx, o(175.2, 396.0).dy)
      ..lineTo(o(217.2, 323.3).dx, o(217.2, 323.3).dy)
      ..quadraticBezierTo(o(224.5, 310.6).dx, o(224.5, 310.6).dy, o(238.0, 316.4).dx, o(238.0, 316.4).dy)
      ..arcTo(inner, 106.631 * deg, -33.262 * deg, false)
      ..quadraticBezierTo(o(287.5, 310.6).dx, o(287.5, 310.6).dy, o(294.9, 323.3).dx, o(294.9, 323.3).dy)
      ..lineTo(o(336.9, 396.0).dx, o(336.9, 396.0).dy)
      ..quadraticBezierTo(o(344.2, 408.8).dx, o(344.2, 408.8).dy, o(331.2, 415.6).dx, o(331.2, 415.6).dy)
      ..close()
      ..moveTo(o(96.4, 331.2).dx, o(96.4, 331.2).dy)
      ..arcTo(outer, 154.775 * deg, 50.451 * deg, false)
      ..quadraticBezierTo(o(103.2, 167.8).dx, o(103.2, 167.8).dy, o(116.0, 175.1).dx, o(116.0, 175.1).dy)
      ..lineTo(o(188.7, 217.1).dx, o(188.7, 217.1).dy)
      ..quadraticBezierTo(o(201.4, 224.5).dx, o(201.4, 224.5).dy, o(195.6, 238.0).dx, o(195.6, 238.0).dy)
      ..arcTo(inner, 196.631 * deg, -33.262 * deg, false)
      ..quadraticBezierTo(o(201.4, 287.5).dx, o(201.4, 287.5).dy, o(188.7, 294.9).dx, o(188.7, 294.9).dy)
      ..lineTo(o(116.0, 336.9).dx, o(116.0, 336.9).dy)
      ..quadraticBezierTo(o(103.2, 344.2).dx, o(103.2, 344.2).dy, o(96.4, 331.2).dx, o(96.4, 331.2).dy)
      ..close();
    canvas.save();
    canvas.clipPath(windows);
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(center, 153.3 * k, ring(const Color(0xFF3A3A44), 29.4));
    canvas.drawCircle(center, 147.0 * k, ring(const Color(0xFF2E2E36), 2));
    canvas.drawCircle(center, 155.4 * k, ring(const Color(0xFF2E2E36), 2));
    canvas.drawCircle(center, 161.7 * k, ring(const Color(0xFF2E2E36), 2));
    canvas.restore();

    canvas.drawCircle(center, 193.2 * k, ring(const Color(0xFF0B0B0E), 5));
    canvas.drawCircle(o(256.0, 256.0), 50.4 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(o(256.0, 256.0), 35.7 * k, Paint()..color = const Color(0xFFD9D9DF));
    canvas.drawCircle(o(256.0, 256.0), 15.8 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(o(256.0, 233.9), 6.3 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(o(275.1, 267.0), 6.3 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(o(236.9, 267.0), 6.3 * k, Paint()..color = const Color(0xFF0B0B0E));
    final pointer = Path()
      ..moveTo(o(256.0, 93.0).dx, o(256.0, 93.0).dy)
      ..lineTo(o(221.0, 6.0).dx, o(221.0, 6.0).dy)
      ..lineTo(o(291.0, 6.0).dx, o(291.0, 6.0).dy)
      ..close();
    canvas.drawPath(pointer, Paint()
      ..color = const Color(0xFF0B0B0E)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 9 * k
      ..strokeJoin = StrokeJoin.round);
    canvas.drawPath(pointer, Paint()..color = const Color(0xFFF5F5F7));
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
