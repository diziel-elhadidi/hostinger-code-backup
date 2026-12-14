import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';

import 'face_source.dart';

/// شاشة تصوير وش السواق: كاميرا، إطار على الوش، فحص جودة، والتقاط أوتوماتيك.
/// أول ما كل الشروط تتحقق بيفضل ثابت ثانية، وبعدها الصورة بتتاخد لوحدها.
class DriverFaceCaptureScreen extends StatefulWidget {
  const DriverFaceCaptureScreen({
    super.key,
    required this.source,
    this.quality = const FaceQuality(),
    this.autoCapture = true,
    this.hold = const Duration(seconds: 1),
    this.title = 'تصوير وش السواق',
    this.subtitle,
  });

  final FaceCameraSource source;
  final FaceQuality quality;

  /// لو false الشاشة بتفضل على حالة «جاهز» من غير ما تصوّر (للمعاينة).
  final bool autoCapture;
  final Duration hold;
  final String title;
  final String? subtitle;

  @override
  State<DriverFaceCaptureScreen> createState() => _DriverFaceCaptureScreenState();
}

class _DriverFaceCaptureScreenState extends State<DriverFaceCaptureScreen> {
  StreamSubscription<FaceSample>? _sub;
  FaceVerdict _verdict = const FaceVerdict(FaceGate.noFace, 'خلي وشك جوه الإطار');
  Timer? _hold;
  double _elapsed = 0;
  bool _capturing = false;
  bool _starting = true;
  String? _error;
  FaceSample? _sample;
  Size _previewSize = Size.zero;

  @override
  void initState() {
    super.initState();
    _boot();
  }

  Future<void> _boot() async {
    try {
      // الاشتراك قبل التشغيل: أول قراءة بتطلع جوه start()، ولو اتشتركنا بعدها بتضيع.
      _sub = widget.source.samples.listen(_onSample);
      await widget.source.start();
      if (!mounted) return;
      setState(() => _starting = false);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _starting = false;
        _error = 'مش قادرين نفتح الكاميرا. اتأكد من صلاحية الكاميرا وجرب تاني.';
      });
    }
  }

  void _onSample(FaceSample s) {
    if (!mounted || _capturing) return;
    final inside = _insideFraction(s);
    final v = widget.quality.evaluate(s, inside: inside);
    setState(() {
      _sample = s;
      _verdict = v;
    });
    if (!widget.autoCapture) return;
    if (v.canCapture) {
      _hold ??= Timer.periodic(const Duration(milliseconds: 100), _tick);
    } else {
      _resetHold();
    }
  }

  /// نسبة مساحة الوش اللي جوه المنطقة الآمنة من الكادر.
  /// الوش بيتحول من إحداثيات الصورة لإحداثيات الشاشة بنفس تحويل BoxFit.cover.
  double _insideFraction(FaceSample s) {
    final face = s.face;
    if (face == null || _previewSize.isEmpty || s.frame.isEmpty) return 1;
    final mapped = _mapRect(face, s.frame, _previewSize);
    final safe = Rect.fromLTWH(
      _previewSize.width * 0.03,
      _previewSize.height * 0.03,
      _previewSize.width * 0.94,
      _previewSize.height * 0.94,
    );
    final hit = mapped.intersect(safe);
    if (hit.isEmpty) return 0;
    return (hit.width * hit.height) / (mapped.width * mapped.height);
  }

  static Rect _mapRect(Rect r, Size img, Size view) {
    final scale = math.max(view.width / img.width, view.height / img.height);
    final dx = (view.width - img.width * scale) / 2;
    final dy = (view.height - img.height * scale) / 2;
    return Rect.fromLTWH(r.left * scale + dx, r.top * scale + dy, r.width * scale, r.height * scale);
  }

  /// الإطار بيتولد من مستطيل الوش نفسه (من الجبهة للدقن)، مش شكل ثابت.
  Rect? _guideRect(Size view) {
    final s = _sample;
    final face = s?.face;
    if (s == null || face == null || view.isEmpty || s.frame.isEmpty) return null;
    final mapped = _mapRect(face, s.frame, view);
    final g = Rect.fromLTRB(
      mapped.left - mapped.width * 0.10,
      mapped.top - mapped.height * 0.16,
      mapped.right + mapped.width * 0.10,
      mapped.bottom + mapped.height * 0.10,
    );
    return Rect.fromLTRB(
      g.left.clamp(0.0, view.width),
      g.top.clamp(0.0, view.height),
      g.right.clamp(0.0, view.width),
      g.bottom.clamp(0.0, view.height),
    );
  }

  void _resetHold() {
    _hold?.cancel();
    _hold = null;
    if (_elapsed != 0) setState(() => _elapsed = 0);
  }

  void _tick(Timer t) {
    final step = 100 / widget.hold.inMilliseconds;
    setState(() => _elapsed += step);
    if (_elapsed >= 1) {
      _resetHold();
      _shoot();
    }
  }

  Future<void> _shoot() async {
    if (_capturing) return;
    setState(() => _capturing = true);
    try {
      final bytes = await widget.source.capture();
      if (!mounted) return;
      final ok = await Navigator.of(context).push<bool>(MaterialPageRoute<bool>(
        builder: (_) => FacePhotoConfirmScreen(bytes: bytes, title: widget.title),
      ));
      if (!mounted) return;
      if (ok == true) {
        Navigator.of(context).pop(bytes);
        return;
      }
      setState(() => _capturing = false);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _capturing = false;
        _error = 'التصوير ماحصلش. جرب تاني.';
      });
    }
  }

  @override
  void dispose() {
    _hold?.cancel();
    _sub?.cancel();
    widget.source.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ok = _verdict.canCapture;
    final counting = ok && widget.autoCapture && _elapsed > 0;
    final ring = switch (_verdict.gate) {
      FaceGate.ok => DzColors.success,
      FaceGate.multiple || FaceGate.noFace => DzColors.danger,
      _ => DzColors.amber,
    };
    final secondsLeft = ((1 - _elapsed) * widget.hold.inMilliseconds / 1000).ceil().clamp(0, 99).toInt();
    return Scaffold(
      backgroundColor: DzColors.bg,
      body: SafeArea(
        child: LayoutBuilder(builder: (context, constraints) {
          _previewSize = Size(constraints.maxWidth, constraints.maxHeight);
          final guide = _guideRect(_previewSize);
          return Stack(
          children: [
            Positioned.fill(child: widget.source.buildPreview(context)),
            Positioned.fill(
              child: IgnorePointer(
                child: CustomPaint(painter: FaceGuidePainter(ring: ring, guide: guide)),
              ),
            ),
            Positioned(
              top: 8,
              left: 8,
              right: 8,
              child: Row(
                children: [
                  _RoundIconButton(icon: Icons.close, onTap: () => Navigator.of(context).maybePop()),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(widget.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white)),
                        if (widget.subtitle != null)
                          Text(widget.subtitle!, style: const TextStyle(fontSize: 12, color: Colors.white70)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Positioned(
              left: 16,
              right: 16,
              bottom: 24,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (counting)
                    _Countdown(progress: _elapsed, seconds: secondsLeft)
                  else
                    _HintBar(
                      text: _starting
                          ? 'بنفتح الكاميرا…'
                          : (_error ?? (ok ? 'تمام، ثابت لحظة…' : _verdict.message)),
                      color: _error != null ? DzColors.danger : (_starting ? DzColors.muted : ring),
                    ),
                  const SizedBox(height: 10),
                  Text(
                    _capturing
                        ? 'بنجهّز الصورة…'
                        : (ok
                            ? 'الصورة بتتاخد أوتوماتيك، متتحركش'
                            : 'بنصوّر لوحدنا أول ما كل الشروط تتحقق'),
                    style: const TextStyle(fontSize: 11, color: Colors.white60),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _capturing ? null : _shoot,
                      icon: const Icon(Icons.photo_camera_outlined),
                      label: const Text('صوّر يدوي'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        side: BorderSide(color: Colors.white.withValues(alpha: 0.7)),
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                    ),
                  ),
                  if (!ok && !_starting)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        'لو صوّرت دلوقتي الصورة ممكن تطلع مش مثالية: ${_verdict.message}',
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 11, color: DzColors.amber),
                      ),
                    ),
                ],
              ),
            ),
          ],
          );
        }),
      ),
    );
  }
}

class _Countdown extends StatelessWidget {
  const _Countdown({required this.progress, required this.seconds});

  final double progress;
  final int seconds;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(
        color: DzColors.surfaceCard.withValues(alpha: 0.94),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: DzColors.success, width: 1.4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox(
            width: 34,
            height: 34,
            child: Stack(
              alignment: Alignment.center,
              children: [
                CircularProgressIndicator(
                  value: progress.clamp(0, 1).toDouble(),
                  strokeWidth: 3,
                  backgroundColor: DzColors.border,
                  color: DzColors.success,
                ),
                Text('$seconds', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Colors.white)),
              ],
            ),
          ),
          const SizedBox(width: 12),
          const Text('ثابت مكانك… بنصوّر', style: TextStyle(fontSize: 14, color: Colors.white)),
        ],
      ),
    );
  }
}

class _HintBar extends StatelessWidget {
  const _HintBar({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: DzColors.surfaceCard.withValues(alpha: 0.92),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color, width: 1.4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.info_outline, size: 18, color: color),
          const SizedBox(width: 8),
          Flexible(child: Text(text, style: const TextStyle(fontSize: 14, color: Colors.white))),
        ],
      ),
    );
  }
}

class _RoundIconButton extends StatelessWidget {
  const _RoundIconButton({required this.icon, required this.onTap});

  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.black.withValues(alpha: 0.45),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Padding(padding: const EdgeInsets.all(9), child: Icon(icon, size: 22, color: Colors.white)),
      ),
    );
  }
}

/// إطار بيتولد من مستطيل الوش اللي الكاشف رجّعه، وتعتيم بره الإطار.
/// لو مفيش وش متلقط، بيرسم إطار إرشادي ثابت خفيف في النص.
class FaceGuidePainter extends CustomPainter {
  const FaceGuidePainter({required this.ring, this.guide});

  final Color ring;
  final Rect? guide;

  @override
  void paint(Canvas canvas, Size size) {
    final g = guide;
    final target = g ??
        Rect.fromCenter(
          center: Offset(size.width / 2, size.height * 0.44),
          width: size.width * 0.62,
          height: size.height * 0.70,
        );
    final radius = Radius.circular(math.min(target.width, target.height) * 0.22);
    final rrect = RRect.fromRectAndRadius(target, radius);
    final path = Path()
      ..addRect(Offset.zero & size)
      ..addRRect(rrect)
      ..fillType = PathFillType.evenOdd;
    canvas.drawPath(path, Paint()..color = Colors.black.withValues(alpha: 0.55));
    canvas.drawRRect(
      rrect,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = g == null ? 2 : 3
        ..color = g == null ? Colors.white.withValues(alpha: 0.45) : ring,
    );
  }

  @override
  bool shouldRepaint(covariant FaceGuidePainter oldDelegate) =>
      oldDelegate.ring != ring || oldDelegate.guide != guide;
}

/// شاشة تأكيد الصورة بعد الالتقاط.
class FacePhotoConfirmScreen extends StatelessWidget {
  const FacePhotoConfirmScreen({super.key, required this.bytes, required this.title});

  final Uint8List bytes;
  final String title;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: DzColors.bg,
      appBar: AppBar(title: Text(title)),
      body: Column(
        children: [
          Expanded(
            child: Center(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: Image.memory(bytes, fit: BoxFit.contain),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).pop(false),
                    icon: const Icon(Icons.refresh),
                    label: const Text('صوّر تاني'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton.icon(
                    onPressed: () => Navigator.of(context).pop(true),
                    icon: const Icon(Icons.check),
                    label: const Text('استخدم الصورة'),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
