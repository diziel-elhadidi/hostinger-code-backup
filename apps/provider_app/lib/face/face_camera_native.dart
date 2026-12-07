import 'dart:async';
import 'dart:typed_data';

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';

import 'face_source.dart';

FaceCameraSource createFaceCamera({String? mode}) => NativeFaceCamera();

/// الكاميرا الأمامية + ML Kit على الجهاز. كل الحساب على الموبايل، مفيش سيرفر.
class NativeFaceCamera implements FaceCameraSource {
  CameraController? _controller;
  FaceDetector? _detector;
  final _out = StreamController<FaceSample>.broadcast();
  bool _busy = false;
  int _tick = 0;

  @override
  Stream<FaceSample> get samples => _out.stream;

  @override
  Future<void> start() async {
    _detector ??= FaceDetector(
      options: FaceDetectorOptions(
        performanceMode: FaceDetectorMode.fast,
        enableClassification: true,
        enableContours: false,
        enableLandmarks: false,
        enableTracking: false,
      ),
    );
    final cams = await availableCameras();
    if (cams.isEmpty) throw StateError('مفيش كاميرا');
    final front = cams.firstWhere(
      (c) => c.lensDirection == CameraLensDirection.front,
      orElse: () => cams.first,
    );
    final controller = CameraController(
      front,
      ResolutionPreset.medium,
      enableAudio: false,
      imageFormatGroup: ImageFormatGroup.nv21,
    );
    await controller.initialize();
    _controller = controller;
    await controller.startImageStream(_onFrame);
  }

  Future<void> _onFrame(CameraImage image) async {
    if (_busy || _controller == null) return;
    if (_tick++ % 3 != 0) return;
    _busy = true;
    try {
      final input = _toInput(image);
      if (input == null) return;
      final faces = await _detector!.processImage(input);
      if (_out.isClosed) return;
      final size = Size(image.width.toDouble(), image.height.toDouble());
      Rect? box;
      if (faces.isNotEmpty) {
        final r = faces.first.boundingBox;
        box = Rect.fromLTWH(r.left, r.top, r.width, r.height);
      }
      _out.add(FaceSample(
        frame: size,
        face: box,
        faceCount: faces.length,
        yaw: faces.isEmpty ? 0 : faces.first.headEulerAngleY ?? 0,
        pitch: faces.isEmpty ? 0 : faces.first.headEulerAngleX ?? 0,
        roll: faces.isEmpty ? 0 : faces.first.headEulerAngleZ ?? 0,
        eyesOpen: faces.isEmpty
            ? null
            : _max(
                faces.first.leftEyeOpenProbability ?? 1,
                faces.first.rightEyeOpenProbability ?? 1,
              ),
        brightness: _brightness(image),
      ));
    } catch (_) {
      // إطار واحد فشل مش مشكلة، اللي بعده هيجي.
    } finally {
      _busy = false;
    }
  }

  double _max(double a, double b) => a > b ? a : b;

  double _brightness(CameraImage image) {
    final y = image.planes.first.bytes;
    if (y.isEmpty) return 0.5;
    var sum = 0;
    var n = 0;
    for (var i = 0; i < y.length; i += 7) {
      sum += y[i];
      n++;
    }
    return n == 0 ? 0.5 : (sum / n) / 255.0;
  }

  InputImage? _toInput(CameraImage image) {
    final controller = _controller;
    if (controller == null) return null;
    final rotation = InputImageRotationValue.fromRawValue(controller.description.sensorOrientation);
    if (rotation == null) return null;
    final format = InputImageFormatValue.fromRawValue(image.format.raw);
    if (format == null) return null;
    final size = Size(image.width.toDouble(), image.height.toDouble());
    if (image.planes.length == 1) {
      return InputImage.fromBytes(
        bytes: image.planes.first.bytes,
        metadata: InputImageMetadata(
          size: size,
          rotation: rotation,
          format: format,
          bytesPerRow: image.planes.first.bytesPerRow,
        ),
      );
    }
    // أندرويد: YUV420 → NV21 (Y ثم VU متبادلين).
    final y = image.planes[0].bytes;
    final u = image.planes[1].bytes;
    final v = image.planes[2].bytes;
    final nv21 = Uint8List(y.length + u.length + v.length);
    nv21.setRange(0, y.length, y);
    var i = y.length;
    for (var j = 0; j < u.length; j++) {
      nv21[i++] = v[j];
      nv21[i++] = u[j];
    }
    return InputImage.fromBytes(
      bytes: nv21,
      metadata: InputImageMetadata(
        size: size,
        rotation: rotation,
        format: InputImageFormat.nv21,
        bytesPerRow: image.planes[0].bytesPerRow,
      ),
    );
  }

  @override
  Widget buildPreview(BuildContext context) {
    final controller = _controller;
    if (controller == null || !controller.value.isInitialized) {
      return const ColoredBox(color: Colors.black, child: Center(child: CircularProgressIndicator()));
    }
    return FittedBox(
      fit: BoxFit.cover,
      child: SizedBox(
        width: controller.value.previewSize?.height ?? 1,
        height: controller.value.previewSize?.width ?? 1,
        child: CameraPreview(controller),
      ),
    );
  }

  @override
  Future<Uint8List> capture() async {
    final controller = _controller;
    if (controller == null) throw StateError('الكاميرا مش جاهزة');
    if (controller.value.isStreamingImages) await controller.stopImageStream();
    final file = await controller.takePicture();
    return file.readAsBytes();
  }

  @override
  Future<void> stop() async {
    final controller = _controller;
    _controller = null;
    if (controller != null) {
      if (controller.value.isStreamingImages) {
        await controller.stopImageStream().catchError((_) {});
      }
      await controller.dispose();
    }
    await _detector?.close();
    _detector = null;
    await _out.close();
  }
}
