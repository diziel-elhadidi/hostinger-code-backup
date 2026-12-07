import 'dart:js_interop';
import 'dart:js_interop_unsafe';

/// بنقرا الاستعلام من شريط العنوان نفسه، لأن <base href> بيشيل الـ query
/// من Uri.base في نسخة الويب المنشورة.
Map<String, String> previewQuery() {
  final loc = globalContext.getProperty<JSObject?>('location'.toJS);
  final search = loc?.getProperty<JSString?>('search'.toJS)?.toDart ?? '';
  if (search.isEmpty) return const {};
  return Uri.parse('https://dz.invalid/$search').queryParameters;
}
