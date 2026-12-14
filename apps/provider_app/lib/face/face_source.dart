import 'dart:typed_data';

import 'package:flutter/material.dart';

/// نتيجة فحص جودة الوش قبل ما نسمح بالتصوير.
enum FaceGate { ok, noFace, multiple, far, near, outOfFrame, dark, bright, covered, turned }

/// قراءة واحدة: عدد الوشوش، مستطيل أول وش، زوايا الراس، وسطوع الصورة.
class FaceSample {
  const FaceSample({
    required this.frame,
    this.face,
    this.faceCount = 0,
    this.yaw = 0,
    this.pitch = 0,
    this.roll = 0,
    this.eyesOpen,
    this.brightness = 0.5,
  });

  final Size frame;
  final Rect? face;
  final int faceCount;
  final double yaw;
  final double pitch;
  final double roll;
  final double? eyesOpen;

  /// متوسط السطوع من 0 لـ1.
  final double brightness;

  /// نسبة عرض الوش من عرض الإطار.
  double get faceRatio => face == null || frame.width == 0 ? 0 : face!.width / frame.width;
}

class FaceVerdict {
  const FaceVerdict(this.gate, this.message);

  final FaceGate gate;
  final String message;

  bool get canCapture => gate == FaceGate.ok;
}

/// حدود الجودة. كلها في مكان واحد عشان تتظبط من غير ما نلمس الشاشة.
class FaceQuality {
  const FaceQuality({
    this.minFaceRatio = 0.28,
    this.maxFaceRatio = 0.75,
    this.maxYaw = 18,
    this.maxPitch = 16,
    this.maxRoll = 14,
    this.minBrightness = 0.28,
    this.maxBrightness = 0.92,
    this.minEyesOpen = 0.35,
    this.minInsideFraction = 0.80,
  });

  final double minFaceRatio;
  final double maxFaceRatio;
  final double maxYaw;
  final double maxPitch;
  final double maxRoll;
  final double minBrightness;
  final double maxBrightness;
  final double minEyesOpen;

  /// أقل نسبة من مساحة الوش لازم تكون جوه المنطقة الآمنة (٠.٨ = ٨٠٪).
  final double minInsideFraction;

  /// [inside] = نسبة مساحة الوش اللي جوه المنطقة الآمنة من الكادر.
  FaceVerdict evaluate(FaceSample s, {double inside = 1}) {
    if (s.faceCount == 0) return const FaceVerdict(FaceGate.noFace, 'خلي وشك جوه الإطار');
    if (s.faceCount > 1) return const FaceVerdict(FaceGate.multiple, 'وش واحد بس');
    if (s.brightness < minBrightness) return const FaceVerdict(FaceGate.dark, 'نور أكتر');
    if (s.brightness > maxBrightness) return const FaceVerdict(FaceGate.bright, 'في نور قوي على وشك، غيّر مكانك');
    if (s.faceRatio < minFaceRatio) return const FaceVerdict(FaceGate.far, 'قرّب شوية');
    if (s.faceRatio > maxFaceRatio) return const FaceVerdict(FaceGate.near, 'ابعد شوية');
    if (inside < minInsideFraction) {
      return const FaceVerdict(FaceGate.outOfFrame, 'وشك طالع بره الكادر، رجّعه للنص');
    }
    if (s.yaw.abs() > maxYaw || s.pitch.abs() > maxPitch || s.roll.abs() > maxRoll) {
      return const FaceVerdict(FaceGate.turned, 'بص للكاميرا وخلي وشك عدل');
    }
    final eyes = s.eyesOpen;
    if (eyes != null && eyes < minEyesOpen) {
      return const FaceVerdict(FaceGate.covered, 'شيل الحاجة من على وشك وافتح عينك');
    }
    return const FaceVerdict(FaceGate.ok, 'تمام');
  }
}

/// مصدر الكاميرا. الشاشة متعرفش إذا كان ده ML Kit على الموبايل
/// ولا كاشف تاني في المتصفح للمعاينة.
abstract class FaceCameraSource {
  Future<void> start();
  Future<void> stop();
  Widget buildPreview(BuildContext context);
  Stream<FaceSample> get samples;
  Future<Uint8List> capture();
}
