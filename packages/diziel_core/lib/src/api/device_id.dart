import 'dart:math';

/// معرّف الجهاز (`did`) اللي السيرفر بيقراه من **كوكي**.
///
/// المواصفة من كود السيرفر (`server.js`):
/// - الاسم `did`، القيمة **٣٢ حرف hex صغير** (مش UUID، مفيش شرطات).
/// - التحقق: `^[a-f0-9]{32}$` — أي قيمة تانية = جهاز جديد.
/// - لو الكوكي مش موجود/مش صالح، السيرفر بيولّد واحد وبيبعت `Set-Cookie`،
///   وده اللي كان بيخلي كل فتحة «جهاز جديد» لأن الويب فيو مش بيحفظها.
///
/// الحل هنا: بنحتفظ بالقيمة اللي السيرفر بعتها (أو بنولّد واحدة بنفس الشكل لو
/// لسه مبعتهاش)، بنخزّنها في تخزين مشفّر دائم، وبنبعتها مع كل طلب.
class DeviceIdStore {
  DeviceIdStore({required this.read, required this.write});

  final Future<String?> Function(String key) read;
  final Future<void> Function(String key, String value) write;

  static const key = 'diziel_device_id';

  /// ٣٢ حرف hex صغير — نفس تحقق السيرفر بالحرف.
  static final pattern = RegExp(r'^[a-f0-9]{32}$');

  static bool isValid(String? v) => v != null && pattern.hasMatch(v.trim());

  String? _cached;
  String? get cached => _cached;

  /// هل القيمة اتحفظت على الجهاز فعلًا؟ لو `false`، القيمة موجودة في الذاكرة
  /// بس وهتضيع لما التطبيق يقفل (والسيرفر هيشوف جهاز جديد بعد كده).
  bool _persisted = true;
  bool get persisted => _persisted;

  /// بيرجّع قيمة صالحة محفوظة، أو بيولّد واحدة جديدة ويحفظها.
  ///
  /// **مابيرميش استثناء لو التخزين فشل**: القيمة بتترجع من الذاكرة، والطلب
  /// بيفضل شايل نفس الـ`did` (السيرفر يشوف نفس الجهاز). الفشل بيتسجل في
  /// [persisted] عشان التطبيق يقول للمستخدم إنه هيدخل تاني بعد ما يقفل.
  /// السكوت هنا كان معناه طلب من غير `did` = جهاز جديد = جلسة ١٤ يوم.
  Future<String> ensure() async {
    String? saved = _cached;
    if (saved == null) {
      try {
        saved = await read(key);
        _persisted = true;
      } catch (_) {
        _persisted = false;
      }
    }
    if (isValid(saved)) {
      _cached = saved!.trim();
      return _cached!;
    }
    // قيمة قديمة غلط (أو UUID من نسخة سابقة) بتتمسح قبل التوليد.
    if (saved != null) await _persist('');
    final id = newDeviceId();
    _cached = id;
    await _persist(id);
    return id;
  }

  /// بيحفظ القيمة اللي السيرفر بعتها في `Set-Cookie` — دي المرجع، مش توليدنا.
  Future<void> adopt(String value) async {
    if (!isValid(value)) return;
    final v = value.trim();
    if (_cached == v) return;
    _cached = v;
    await _persist(v);
  }

  /// كتابة على التخزين: الفشل بيتسجل، ومابيمنعش الشغل بالذاكرة.
  Future<void> _persist(String value) async {
    try {
      await write(key, value);
      _persisted = true;
    } catch (_) {
      _persisted = false;
    }
  }
}

/// ٣٢ حرف hex صغير من مولد عشوائي آمن — مكافئ `crypto.randomBytes(16).toString('hex')`.
String newDeviceId() {
  final r = Random.secure();
  return List<int>.generate(16, (_) => r.nextInt(256))
      .map((b) => b.toRadixString(16).padLeft(2, '0'))
      .join();
}
