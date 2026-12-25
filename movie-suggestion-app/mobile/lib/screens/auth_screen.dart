import 'dart:math' as math;

import 'package:flutter/material.dart';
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
        decoration: const BoxDecoration(
          gradient: RadialGradient(
            center: Alignment.topCenter,
            radius: 1.2,
            colors: [Color(0x59027AC3), AppColors.bg],
            stops: [0, 0.6],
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
                      Text(_register ? 'Create your account' : 'Welcome back', textAlign: TextAlign.center, style: t.headlineSmall),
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
                        decoration: InputDecoration(labelText: _register ? 'Username' : 'Username or email'),
                        validator: (v) {
                          if (v == null || v.trim().isEmpty) return 'Required';
                          if (_register && !RegExp(r'^[A-Za-z0-9_]{3,30}$').hasMatch(v.trim())) {
                            return '3 to 30 letters, numbers or underscores';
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
                          decoration: const InputDecoration(labelText: 'Email'),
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
                          labelText: 'Password',
                          helperText: _register ? 'At least 8 characters, with a letter and a number' : null,
                          suffixIcon: IconButton(
                            tooltip: _obscure ? 'Show password' : 'Hide password',
                            icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                            onPressed: () => setState(() => _obscure = !_obscure),
                          ),
                        ),
                        validator: (v) {
                          if (v == null || v.isEmpty) return 'Required';
                          if (_register && (v.length < 8 || !RegExp(r'[A-Za-z]').hasMatch(v) || !RegExp(r'\d').hasMatch(v))) {
                            return 'At least 8 characters, with a letter and a number';
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: AppSpace.xl),
                      ElevatedButton(
                        onPressed: _busy ? null : _submit,
                        style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(56)),
                        child: _busy
                            ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                            : Text(_register ? 'Create account' : 'Log in'),
                      ),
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

/// The Reel Society mark: a film reel in four colors, one per step of a movie
/// night (suggest, spin, watch, review), with a strip of film running off it.
/// Generated from the same drawing as frontend/public/logo.svg (a 512 grid).
class BrandMark extends StatelessWidget {
  final double size;

  const BrandMark({super.key, this.size = 28});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Reel Society logo',
      child: SizedBox(width: size, height: size, child: CustomPaint(painter: _ReelPainter())),
    );
  }
}

class _ReelPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 512;
    final c = Offset(172 * k, 248 * k);
    final dark = Paint()..color = const Color(0xFF0B0B0E);
    final reel = Rect.fromCircle(center: c, radius: 140 * k);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(172 * k, 330 * k, 484 * k, 388 * k), Radius.circular(10 * k)), Paint()..color = const Color(0xFF9A9AA4));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(316 * k, 337 * k, 327 * k, 347 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(316 * k, 371 * k, 327 * k, 381 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(338 * k, 337 * k, 349 * k, 347 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(338 * k, 371 * k, 349 * k, 381 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(360 * k, 337 * k, 371 * k, 347 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(360 * k, 371 * k, 371 * k, 381 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(382 * k, 337 * k, 393 * k, 347 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(382 * k, 371 * k, 393 * k, 381 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(404 * k, 337 * k, 415 * k, 347 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(404 * k, 371 * k, 415 * k, 381 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(426 * k, 337 * k, 437 * k, 347 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(426 * k, 371 * k, 437 * k, 381 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(448 * k, 337 * k, 459 * k, 347 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(448 * k, 371 * k, 459 * k, 381 * k), Radius.circular(3 * k)), Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(318 * k, 352 * k, 364 * k, 366 * k), Radius.circular(4 * k)), Paint()..color = const Color(0xFF3A3A44));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(372 * k, 352 * k, 418 * k, 366 * k), Radius.circular(4 * k)), Paint()..color = const Color(0xFF3A3A44));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(426 * k, 352 * k, 472 * k, 366 * k), Radius.circular(4 * k)), Paint()..color = const Color(0xFF3A3A44));
    canvas.drawCircle(c, 149 * k, dark);
    canvas.drawArc(reel, -90 * math.pi / 180, math.pi / 2, true, Paint()..color = const Color(0xFFB8862F));
    canvas.drawArc(reel, 0 * math.pi / 180, math.pi / 2, true, Paint()..color = const Color(0xFF1F5F8B));
    canvas.drawArc(reel, 90 * math.pi / 180, math.pi / 2, true, Paint()..color = const Color(0xFFB5524F));
    canvas.drawArc(reel, 180 * math.pi / 180, math.pi / 2, true, Paint()..color = const Color(0xFF3F8F68));
    canvas.drawCircle(c, 121 * k, Paint()
      ..color = const Color(0xFF0B0B0E)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 8 * k);
    final seam = Paint()
      ..color = const Color(0xFF0B0B0E)
      ..strokeWidth = 9 * k;
    canvas.drawLine(Offset(172 * k, 108 * k), Offset(172 * k, 388 * k), seam);
    canvas.drawLine(Offset(32 * k, 248 * k), Offset(312 * k, 248 * k), seam);
    canvas.drawCircle(Offset(225.7 * k, 194.3 * k), 27 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(Offset(225.7 * k, 301.7 * k), 27 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(Offset(118.3 * k, 301.7 * k), 27 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(Offset(118.3 * k, 194.3 * k), 27 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(Offset(172.0 * k, 248.0 * k), 26 * k, Paint()..color = const Color(0xFF0B0B0E));
    canvas.drawCircle(Offset(172.0 * k, 248.0 * k), 10 * k, Paint()..color = const Color(0xFFF5F5F7));
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
