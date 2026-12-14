import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Which app is opening. Same identity, same length, a different accent:
/// the client splash is pure brand cyan, the partner splash carries the fleet
/// and earnings accent (amber route, moving marker, «أسطولك وأرباحك»).
enum DzSplashFlavor { client, partner }

/// The animated brand splash every Diziel app opens with.
///
/// The Diziel mark grows in on the dark base, the name «ديزل» rises under it,
/// then a brand accent draws itself and the whole overlay fades away to reveal
/// whatever is already built underneath (sign-in or the home screen). It never
/// blocks work: the app builds behind it while the animation plays.
class DzSplash extends StatefulWidget {
  const DzSplash({
    super.key,
    required this.onDone,
    this.flavor = DzSplashFlavor.client,
    this.title = 'ديزل',
    this.total = const Duration(milliseconds: 2200),
  });

  /// Called once, when the overlay has faded out and can be removed.
  final VoidCallback onDone;

  final DzSplashFlavor flavor;

  /// The brand name under the mark.
  final String title;

  /// Whole sequence, start to fade-out. Kept under 3 seconds (owner rule).
  final Duration total;

  @override
  State<DzSplash> createState() => _DzSplashState();
}

class _DzSplashState extends State<DzSplash> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: widget.total);

  bool get _partner => widget.flavor == DzSplashFlavor.partner;

  // Mark: fades in and grows 0.72 → 1.0.
  late final Animation<double> _markOpacity =
      CurvedAnimation(parent: _c, curve: const Interval(0, 0.22, curve: Curves.easeOut));
  late final Animation<double> _markScale =
      Tween<double>(begin: 0.72, end: 1).animate(CurvedAnimation(parent: _c, curve: const Interval(0, 0.27, curve: Curves.easeOutCubic)));

  // Soft glow behind the mark: brand cyan for the client, fleet amber for the partner.
  late final Animation<double> _glow =
      CurvedAnimation(parent: _c, curve: const Interval(0.04, 0.34, curve: Curves.easeOut));

  // Name: fades in while rising 16 px.
  late final Animation<double> _nameOpacity =
      CurvedAnimation(parent: _c, curve: Interval(_partner ? 0.18 : 0.23, _partner ? 0.45 : 0.50, curve: Curves.easeOut));
  late final Animation<double> _nameLift =
      Tween<double>(begin: 16, end: 0).animate(CurvedAnimation(parent: _c, curve: Interval(_partner ? 0.18 : 0.23, _partner ? 0.50 : 0.55, curve: Curves.easeOutCubic)));

  // Client: a thin brand rule draws itself under the name.
  late final Animation<double> _rule =
      CurvedAnimation(parent: _c, curve: const Interval(0.50, 0.72, curve: Curves.easeInOut));

  // Partner: the line under the name, and the marker travelling along it.
  late final Animation<double> _route =
      CurvedAnimation(parent: _c, curve: const Interval(0.46, 0.78, curve: Curves.easeInOut));
  late final Animation<double> _subtitle =
      CurvedAnimation(parent: _c, curve: const Interval(0.40, 0.66, curve: Curves.easeOut));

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

  Widget _mark() => SizedBox(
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
                    colors: [
                      (_partner ? DzColors.amber : DzColors.blue).withValues(alpha: 0.30),
                      DzColors.bg.withValues(alpha: 0),
                    ],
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
      );

  Widget _name() => Transform.translate(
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
              color: DzColors.paper,
              letterSpacing: 2,
            ),
          ),
        ),
      );

  /// Client accent: one brand rule that draws from the centre out.
  Widget _brandRule() => SizedBox(
        height: 2,
        width: 96,
        child: Align(
          alignment: Alignment.center,
          child: FractionallySizedBox(
            widthFactor: _rule.value.clamp(0, 1),
            child: Container(
              height: 2,
              decoration: BoxDecoration(color: DzColors.blue, borderRadius: BorderRadius.circular(2)),
            ),
          ),
        ),
      );

  /// Partner accent: a route that draws across with a marker travelling it,
  /// the fleet and earnings line under the brand.
  Widget _routeLine() => SizedBox(
        width: 156,
        height: 22,
        child: LayoutBuilder(
          builder: (context, c) {
            final w = c.maxWidth;
            final t = _route.value.clamp(0.0, 1.0);
            final x = -w / 2 + 8 + (w - 16) * t;
            return Stack(
              alignment: Alignment.center,
              children: [
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: FractionallySizedBox(
                    widthFactor: t,
                    child: Container(
                      height: 2,
                      decoration: BoxDecoration(
                        color: DzColors.amber.withValues(alpha: 0.45),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                ),
                Opacity(
                  opacity: (t * 2).clamp(0, 1),
                  child: Transform.translate(
                    offset: Offset(x, 0),
                    child: Container(
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: DzColors.amber,
                        boxShadow: [BoxShadow(color: DzColors.amber.withValues(alpha: 0.45), blurRadius: 10)],
                      ),
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      );

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) => Opacity(
        opacity: _overlayOpacity.value.clamp(0, 1),
        child: Material(
          color: DzColors.bg,
          child: Center(
            child: Semantics(
              label: _partner ? 'ديزل — أسطولك وأرباحك' : 'ديزل',
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  _mark(),
                  _name(),
                  if (_partner) ...[
                    const SizedBox(height: 6),
                    Opacity(
                      opacity: _subtitle.value.clamp(0, 1),
                      child: Text(
                        'أسطولك وأرباحك',
                        style: TextStyle(
                          fontFamily: 'DZFrank',
                          fontSize: 15,
                          height: 1.2,
                          color: DzColors.muted,
                          letterSpacing: 1,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    _routeLine(),
                  ] else ...[
                    const SizedBox(height: 14),
                    _brandRule(),
                  ],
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
  const DzSplashGate({super.key, required this.child, this.flavor = DzSplashFlavor.client});

  final Widget child;
  final DzSplashFlavor flavor;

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
        if (_show) DzSplash(flavor: widget.flavor, onDone: () => setState(() => _show = false)),
      ],
    );
  }
}
