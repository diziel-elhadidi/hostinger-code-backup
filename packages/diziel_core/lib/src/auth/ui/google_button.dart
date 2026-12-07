import 'package:flutter/material.dart';

import '../../models/account.dart';
import '../../theme/app_theme.dart';
import '../auth_controller.dart';
import '../auth_repository.dart';
import '../google_signin.dart';

/// Official Google sign-in button: white surface, the Google "G", dark grey
/// label, hairline border. Google's own colours, our height and radius.
class GoogleSignInButton extends StatelessWidget {
  const GoogleSignInButton({super.key, required this.onPressed, this.busy = false, this.label = 'تسجيل الدخول باستخدام Google'});

  final VoidCallback? onPressed;
  final bool busy;

  /// زرار التسجيل بيقول «سجّل بحساب جوجل»، ونفس الشكل بالظبط.
  final String label;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 50,
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8),
        child: InkWell(
          borderRadius: BorderRadius.circular(8),
          onTap: busy ? null : onPressed,
          child: Container(
            decoration: BoxDecoration(
              border: Border.all(color: const Color(0xFF747775)),
              borderRadius: BorderRadius.circular(8),
            ),
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (busy)
                  const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: Color(0xFF1F1F1F)))
                else
                  Image.asset('assets/images/branding/g-logo.png', package: 'diziel_core', height: 20, width: 20),
                const SizedBox(width: 10),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Color(0xFF1F1F1F), fontSize: 15, fontWeight: FontWeight.w500, fontFamily: 'DZReadex'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// "أو" between Google and the phone form.
class OrDivider extends StatelessWidget {
  const OrDivider({super.key});

  @override
  Widget build(BuildContext context) {
    return Row(children: [
      const Expanded(child: Divider(color: DzColors.border, height: 1)),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Text('أو', style: TextStyle(color: DzColors.muted, fontWeight: FontWeight.w700, fontSize: 13)),
      ),
      const Expanded(child: Divider(color: DzColors.border, height: 1)),
    ]);
  }
}

/// The Google button plus its states: busy, and the message that shows when the
/// build has no client id yet. The token goes to the server, which verifies it
/// and issues the session; the app never signs anyone in on its own.
class GoogleSignInSection extends StatefulWidget {
  const GoogleSignInSection({super.key, required this.onSignedIn, this.service});

  final void Function(UserAccount account) onSignedIn;
  final GoogleAuthService? service;

  @override
  State<GoogleSignInSection> createState() => _GoogleSignInSectionState();
}

class _GoogleSignInSectionState extends State<GoogleSignInSection> {
  late final GoogleAuthService _service = widget.service ?? GoogleAuthService();
  bool _busy = false;
  String? _error;

  Future<void> _start() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final google = await _service.signIn();
      final auth = AuthScope.of(context);
      final account = await auth.repository.loginWithGoogle(google.idToken, auth.surface);
      if (!mounted) return;
      widget.onSignedIn(account);
    } on GoogleAuthCancelled {
      // The user closed Google's sheet. Nothing to say.
    } on GoogleAuthNotConfigured catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } catch (e) {
      debugPrint('GoogleSignIn failed: $e');
      if (mounted) setState(() => _error = 'مش عارفين نكمل الدخول بجوجل دلوقتي. جرّب تاني أو ادخل بالموبايل وكلمة السر.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final configured = _service.config.isCompleteForPlatform;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        GoogleSignInButton(onPressed: _start, busy: _busy),
        if (!configured && _error == null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'الدخول بجوجل لسه مش متظبط في النسخة دي.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(color: DzColors.muted),
            ),
          ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: DzColors.dangerFill.withValues(alpha: 0.18),
                border: Border.all(color: DzColors.danger.withValues(alpha: 0.55)),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Icon(Icons.error_outline, color: DzColors.danger, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(_error!, style: TextStyle(color: DzColors.paper, fontSize: 13, height: 1.6)),
                ),
              ]),
            ),
          ),
      ],
    );
  }
}

