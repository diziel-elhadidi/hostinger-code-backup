import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// The animated brand splash every Diziel app opens with.
///
/// One identity for the three apps: the Diziel mark grows in on the dark base,
/// the name «ديزل» rises under it, a thin brand rule draws itself, and the whole
/// overlay fades away to reveal whatever is already built underneath (sign-in
/// or the home screen). It never blocks work: the app builds behind it while
/// the animation plays.
class DzSplash extends StatefulWidget {
  const DzSplash({
    super.key,
    required this.onDone,
    this.title = 'ديزل',
    this.total = const Duration(milliseconds: 2200),
  });

  /// Called once, when the overlay has faded out and can be removed.
  final VoidCallback onDone;

  /// The brand name under the mark.
  final String title;

  /// Whole sequence, start to fade-out. Kept under 3 seconds (owner rule).
  final Duration total;

  @override
  State<DzSplash> createState() => _DzSplashState();
}

class _DzSplashState extends State<DzSplash> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: widget.total);

  // Mark: fades in and grows 0.72 → 1.0.
  late final Animation<double> _markOpacity =
      CurvedAnimation(parent: _c, curve: const Interval(0, 0.22, curve: Curves.easeOut));
  late final Animation<double> _markScale =
      Tween<double>(begin: 0.72, end: 1).animate(CurvedAnimation(parent: _c, curve: const Interval(0, 0.27, curve: Curves.easeOutCubic)));

  // Soft brand glow behind the mark.
  late final Animation<double> _glow =
      CurvedAnimation(parent: _c, curve: const Interval(0.04, 0.34, curve: Curves.easeOut));

  // Name: fades in while rising 16 px.
  late final Animation<double> _nameOpacity =
      CurvedAnimation(parent: _c, curve: const Interval(0.23, 0.50, curve: Curves.easeOut));
  late final Animation<double> _nameLift =
      Tween<double>(begin: 16, end: 0).animate(CurvedAnimation(parent: _c, curve: const Interval(0.23, 0.55, curve: Curves.easeOutCubic)));

  // Thin rule draws itself under the name.
  late final Animation<double> _rule =
      CurvedAnimation(parent: _c, curve: const Interval(0.50, 0.72, curve: Curves.easeInOut));

  // Whole overlay fades out at the end, revealing the app underneath.
  late final Animation<double> _overlayOpacity =
      Tween<double>(begin: 1, end: 0).animate(CurvedAnimation(parent: _c, curve: const Interval(0.80, 1, curve: Curves.easeInOut)));

  @override
  void initState() {
    super.initState();
    _c.addStatusListener((s) {
      if (s == AnimationStatus.completed) widget.onDone();
    });
    // Respect the OS "remove animations" setting: show the finished frame briefly.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) {
        _c.value = 0.8;
        Future<void>.delayed(const Duration(milliseconds: 250), () {
          if (mounted) widget.onDone();
        });
      } else {
        _c.forward();
      }
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final text = DzColors.paper;
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) => Opacity(
        opacity: _overlayOpacity.value.clamp(0, 1),
        child: Material(
          color: DzColors.bg,
          child: Center(
            child: Semantics(
              label: 'ديزل',
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox(
                    width: 168,
                    height: 168,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        Opacity(
                          opacity: (_glow.value * 0.55).clamp(0, 1),
                          child: Container(
                            width: 168,
                            height: 168,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              gradient: RadialGradient(
                                colors: [DzColors.blue.withValues(alpha: 0.30), DzColors.bg.withValues(alpha: 0)],
                              ),
                            ),
                          ),
                        ),
                        Opacity(
                          opacity: _markOpacity.value.clamp(0, 1),
                          child: Transform.scale(
                            scale: _markScale.value,
                            child: Image.asset(
                              'assets/images/branding/dz_mark.png',
                              package: 'diziel_core',
                              width: 132,
                              height: 132,
                              filterQuality: FilterQuality.high,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 0),
                  Transform.translate(
                    offset: Offset(0, _nameLift.value),
                    child: Opacity(
                      opacity: _nameOpacity.value.clamp(0, 1),
                      child: Text(
                        widget.title,
                        style: TextStyle(
                          fontFamily: 'DZReem',
                          fontSize: 40,
                          height: 1.1,
                          fontWeight: FontWeight.w600,
                          color: text,
                          letterSpacing: 2,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    height: 2,
                    width: 96,
                    child: Align(
                      alignment: Alignment.center,
                      child: FractionallySizedBox(
                        widthFactor: _rule.value.clamp(0, 1),
                        child: Container(
                          height: 2,
                          decoration: BoxDecoration(
                            color: DzColors.blue,
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Wraps the app's home in the splash overlay, then drops it for good.
class DzSplashGate extends StatefulWidget {
  const DzSplashGate({super.key, required this.child});

  final Widget child;

  @override
  State<DzSplashGate> createState() => _DzSplashGateState();
}

class _DzSplashGateState extends State<DzSplashGate> {
  bool _show = true;

  @override
  Widget build(BuildContext context) {
    // The app is built behind the splash the whole time, so the hand-over has
    // no cut and no extra wait.
    return Stack(
      fit: StackFit.expand,
      children: [
        widget.child,
        if (_show) DzSplash(onDone: () => setState(() => _show = false)),
      ],
    );
  }
}

/// Small helper kept next to the splash so callers can reserve the same size.
double splashMarkSize(BuildContext context) => math.min(132, MediaQuery.sizeOf(context).width * 0.35);
