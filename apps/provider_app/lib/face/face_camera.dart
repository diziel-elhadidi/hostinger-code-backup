import 'face_source.dart';
import 'face_camera_native.dart' if (dart.library.js_interop) 'face_camera_web.dart' as impl;

/// بيختار المصدر حسب المنصة: ML Kit على الموبايل، وكاشف المتصفح في نسخة الويب.
/// [mode] بيتستخدم في المعاينة بس (اختيار صورة الاختبار).
FaceCameraSource createFaceCamera({String? mode}) => impl.createFaceCamera(mode: mode);
