/// Egyptian input normalization and validation.
library;

/// Converts Arabic-Indic (٠-٩) and Persian (۰-۹) digits to 0-9.
String normalizeDigits(String input) {
  final out = StringBuffer();
  for (final rune in input.runes) {
    if (rune >= 0x0660 && rune <= 0x0669) {
      out.writeCharCode(0x30 + rune - 0x0660);
    } else if (rune >= 0x06F0 && rune <= 0x06F9) {
      out.writeCharCode(0x30 + rune - 0x06F0);
    } else {
      out.writeCharCode(rune);
    }
  }
  return out.toString();
}

/// Returns the mobile in E.164 form (`+201XXXXXXXXX`) or null if invalid.
///
/// Accepts `01X…`, `+201X…`, `00201X…` and `201X…`, with spaces, dashes and
/// Arabic digits.
String? normalizeEgyptMobile(String input) {
  var digits = normalizeDigits(input).replaceAll(RegExp(r'[\s\-()]'), '');
  if (digits.startsWith('+20')) {
    digits = '0${digits.substring(3)}';
  } else if (digits.startsWith('0020')) {
    digits = '0${digits.substring(4)}';
  } else if (digits.startsWith('20') && digits.length == 12) {
    digits = '0${digits.substring(2)}';
  }
  if (!RegExp(r'^01[0125]\d{8}$').hasMatch(digits)) return null;
  return '+20${digits.substring(1)}';
}

/// What the sign-in field sends: an Egyptian mobile in local form (`01XXXXXXXXX`),
/// or an account code such as `cd-004` (accounts opened from the dashboard).
/// Returns null when it is neither.
String? normalizeLoginId(String input) {
  final mobile = normalizeEgyptMobile(input);
  if (mobile != null) return '0${mobile.substring(3)}';
  final id = normalizeDigits(input).trim();
  return RegExp(r'^[A-Za-z0-9][A-Za-z0-9._-]{2,40}$').hasMatch(id) ? id : null;
}

String? validateLoginField(String? value) =>
    normalizeLoginId(value ?? '') == null ? 'اكتب رقم موبايلك (مثلاً 01012345678) أو كود حسابك' : null;

/// Governorate codes used in digits 8-9 of the national ID.
const egyptGovernorates = <String, String>{
  '01': 'القاهرة', '02': 'الإسكندرية', '03': 'بورسعيد', '04': 'السويس',
  '11': 'دمياط', '12': 'الدقهلية', '13': 'الشرقية', '14': 'القليوبية',
  '15': 'كفر الشيخ', '16': 'الغربية', '17': 'المنوفية', '18': 'البحيرة',
  '19': 'الإسماعيلية', '21': 'الجيزة', '22': 'بني سويف', '23': 'الفيوم',
  '24': 'المنيا', '25': 'أسيوط', '26': 'سوهاج', '27': 'قنا', '28': 'أسوان',
  '29': 'الأقصر', '31': 'البحر الأحمر', '32': 'الوادي الجديد', '33': 'مطروح',
  '34': 'شمال سيناء', '35': 'جنوب سيناء', '88': 'خارج الجمهورية',
};

class NationalIdInfo {
  const NationalIdInfo({required this.birthDate, required this.governorateCode, required this.isMale});

  final DateTime birthDate;
  final String governorateCode;
  final bool isMale;

  String get governorateName => egyptGovernorates[governorateCode] ?? '';
}

/// Structural check of a 14-digit national ID (century, birth date,
/// governorate, gender digit). This only catches typos: the real check is the
/// document review, and the server stores the number as a keyed HMAC, never
/// as a plain hash (14 structured digits are easy to brute-force).
NationalIdInfo? parseNationalId(String input, {DateTime? now}) {
  final id = normalizeDigits(input).replaceAll(RegExp(r'\s'), '');
  if (!RegExp(r'^\d{14}$').hasMatch(id)) return null;
  final century = switch (id[0]) { '2' => 1900, '3' => 2000, _ => null };
  if (century == null) return null;
  final year = century + int.parse(id.substring(1, 3));
  final month = int.parse(id.substring(3, 5));
  final day = int.parse(id.substring(5, 7));
  final date = DateTime(year, month, day);
  if (date.year != year || date.month != month || date.day != day) return null;
  if (date.isAfter(now ?? DateTime.now())) return null;
  final gov = id.substring(7, 9);
  if (!egyptGovernorates.containsKey(gov)) return null;
  return NationalIdInfo(birthDate: date, governorateCode: gov, isMale: int.parse(id[12]).isOdd);
}

/// Password rule from spec §53.1: at least 8 characters.
String? validatePassword(String? value) {
  if (value == null || value.length < 8) return 'كلمة السر لازم تكون 8 حروف أو أرقام على الأقل';
  return null;
}

String? validateMobileField(String? value) =>
    normalizeEgyptMobile(value ?? '') == null ? 'اكتب رقم موبايل مصري صحيح، مثلاً 01012345678' : null;
