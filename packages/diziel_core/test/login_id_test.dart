import 'package:diziel_core/diziel_core.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('mobile in any form becomes local 01 form', () {
    expect(normalizeLoginId('01000000301'), '01000000301');
    expect(normalizeLoginId('+20 100 000 0301'), '01000000301');
    expect(normalizeLoginId('٠١٠٠٠٠٠٠٣٠١'), '01000000301');
  });
  test('account codes from the dashboard are accepted as typed', () {
    expect(normalizeLoginId(' cd-004 '), 'cd-004');
    expect(normalizeLoginId('tst.sales.1'), 'tst.sales.1');
  });
  test('junk is refused', () {
    expect(normalizeLoginId(''), isNull);
    expect(normalizeLoginId('ab'), isNull);
    expect(validateLoginField('a b c'), isNotNull);
  });
}
