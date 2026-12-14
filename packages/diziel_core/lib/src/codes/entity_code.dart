import 'dart:math';

import '../validation/egypt.dart';

/// Prefixes for readable entity codes (spec §41).
enum EntityPrefix {
  ord, // طلب
  trp, // رحلة
  trk, // رأس (قاطرة)
  trl, // مقطورة
  rgd, // جامبو / مركبة واحدة
  drv, // سائق
  own, // مالك
  agt, // وكيل
  ofc, // مكتب
  clt, // عميل
  rep, // مندوب
  inv, // فاتورة
  pay, // دفعة
  led, // قيد مالي
  cpn, // كوبون
  ref, // كود إحالة
  dsp, // نزاع
  tkt, // تذكرة
  adv, // إعلان
}

/// Readable, non-sequential codes: `PREFIX-XXXXXXC`.
///
/// The body uses an alphabet without look-alike characters (no O, I, L, 0, 1)
/// and ends with a Luhn mod-N check character that catches typing mistakes.
/// A code is a display identifier only: knowing it never grants access.
class EntityCode {
  EntityCode._();

  static const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  static final _random = Random.secure();

  static String generate(EntityPrefix prefix, {int length = 6, Random? random}) {
    final rnd = random ?? _random;
    final body = List.generate(length, (_) => alphabet[rnd.nextInt(alphabet.length)]).join();
    return '${prefix.name.toUpperCase()}-$body${_checkChar(body)}';
  }

  /// Uppercases, converts Arabic-Indic digits and removes spaces.
  static String normalize(String input) =>
      normalizeDigits(input).replaceAll(RegExp(r'\s'), '').toUpperCase();

  static bool isValid(String input, {EntityPrefix? expected}) {
    final code = normalize(input);
    final dash = code.indexOf('-');
    if (dash <= 0) return false;
    final prefix = code.substring(0, dash);
    final body = code.substring(dash + 1);
    if (!EntityPrefix.values.any((p) => p.name.toUpperCase() == prefix)) return false;
    if (expected != null && expected.name.toUpperCase() != prefix) return false;
    if (body.length < 7 || body.length > 9) return false;
    if (body.split('').any((c) => !alphabet.contains(c))) return false;
    return _checksumOk(body);
  }

  static String _checkChar(String body) {
    final n = alphabet.length;
    var factor = 2;
    var sum = 0;
    for (var i = body.length - 1; i >= 0; i--) {
      var addend = factor * alphabet.indexOf(body[i]);
      factor = factor == 2 ? 1 : 2;
      addend = addend ~/ n + addend % n;
      sum += addend;
    }
    return alphabet[(n - sum % n) % n];
  }

  static bool _checksumOk(String bodyWithCheck) {
    final n = alphabet.length;
    var factor = 1;
    var sum = 0;
    for (var i = bodyWithCheck.length - 1; i >= 0; i--) {
      var addend = factor * alphabet.indexOf(bodyWithCheck[i]);
      factor = factor == 2 ? 1 : 2;
      addend = addend ~/ n + addend % n;
      sum += addend;
    }
    return sum % n == 0;
  }
}
