import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import 'face_source.dart';

@JS('dzFaceAnalyze')
external JSPromise<JSAny?> _dzFaceAnalyze(JSString mode);

FaceCameraSource createFaceCamera({String? mode}) => WebFaceCamera(mode: mode);

/// نسخة الويب للمعاينة بس: بتحلل صورة اختبار بكاشف في المتصفح
/// (MediaPipe) بدل كاميرا حقيقية، وترجّع نفس القراءات اللي ML Kit بيرجّعها.
class WebFaceCamera implements FaceCameraSource {
  WebFaceCamera({this.mode});

  final String? mode;
  final _out = StreamController<FaceSample>.broadcast();
  Uint8List? _image;
  bool _started = false;

  @override
  Stream<FaceSample> get samples => _out.stream;

  @override
  Future<void> start() async {
    if (_started) return;
    _started = true;
    final m = mode ?? Uri.base.queryParameters['face'] ?? 'ok';
    try {
      final res = await _dzFaceAnalyze(m.toJS).toDart;
      final raw = (res as JSString).toDart;
      final data = jsonDecode(raw) as Map<String, dynamic>;
      final image = data['image'] as String?;
      if (image != null) _image = base64Decode(image.split(',').last);
      final box = data['box'] as Map<String, dynamic>?;
      _out.add(FaceSample(
        frame: Size((data['w'] as num).toDouble(), (data['h'] as num).toDouble()),
        faceCount: (data['count'] as num).toInt(),
        face: box == null
            ? null
            : Rect.fromLTWH(
                (box['x'] as num).toDouble(),
                (box['y'] as num).toDouble(),
                (box['w'] as num).toDouble(),
                (box['h'] as num).toDouble(),
              ),
        brightness: (data['brightness'] as num).toDouble(),
      ));
    } catch (_) {
      _out.add(const FaceSample(frame: Size(4, 3), faceCount: 0, brightness: 0.5));
    }
  }

  @override
  Widget buildPreview(BuildContext context) {
    final img = _image;
    if (img == null) {
      return const ColoredBox(color: Colors.black, child: Center(child: CircularProgressIndicator()));
    }
    return SizedBox.expand(child: Image.memory(img, fit: BoxFit.cover));
  }

  @override
  Future<Uint8List> capture() async {
    final img = _image;
    if (img == null) throw StateError('مفيش صورة');
    return img;
  }

  @override
  Future<void> stop() async {
    await _out.close();
  }
}
