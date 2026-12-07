import 'dart:js_interop';
import 'dart:js_interop_unsafe';

/// الحدث نفسه محفوظ في index.html (window.__dzInstallEvent)، والويب بس
/// بيسأل: جاهز ولا لأ، وافتح النافذة.
bool _call(String name) {
  final result = globalContext.callMethod(name.toJS);
  return (result as JSBoolean?)?.toDart ?? false;
}

bool canInstall() => _call('dzInstallReady');

bool promptInstall() => _call('dzInstallPrompt');

bool isIosBrowser() {
  final nav = globalContext.getProperty<JSObject?>('navigator'.toJS);
  final ua = nav?.getProperty<JSString?>('userAgent'.toJS)?.toDart ?? '';
  return ua.contains('iPhone') || ua.contains('iPad');
}
