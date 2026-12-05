import 'dart:math';

import 'package:diziel_core/diziel_core.dart';
import 'package:diziel_core/src/auth/dev_seed.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('EntityCode', () {
    test('generated codes are valid and use the safe alphabet', () {
      final rnd = Random(42);
      for (var i = 0; i < 500; i++) {
        final code = EntityCode.generate(EntityPrefix.ord, random: rnd);
        expect(code, matches(RegExp(r'^ORD-[2-9A-HJKMNP-Z]{7}$')));
        expect(EntityCode.isValid(code), isTrue);
        expect(EntityCode.isValid(code, expected: EntityPrefix.ord), isTrue);
        expect(EntityCode.isValid(code, expected: EntityPrefix.trp), isFalse);
      }
    });

    test('a single changed character is detected', () {
      final code = EntityCode.generate(EntityPrefix.ref, random: Random(7));
      final chars = code.split('');
      final i = chars.length - 3;
      chars[i] = chars[i] == 'A' ? 'B' : 'A';
      expect(EntityCode.isValid(chars.join()), isFalse);
    });

    test('normalize handles lowercase, spaces and Arabic digits', () {
      expect(EntityCode.normalize(' ref-ab٢ c '), 'REF-AB2C');
    });
  });

  group('Egypt validation', () {
    test('mobile numbers normalize to E.164', () {
      expect(normalizeEgyptMobile('01012345678'), '+201012345678');
      expect(normalizeEgyptMobile('+20 101 234 5678'), '+201012345678');
      expect(normalizeEgyptMobile('00201512345678'), '+201512345678');
      expect(normalizeEgyptMobile('٠١٢٢٣٤٥٦٧٨٩'), '+201223456789');
      expect(normalizeEgyptMobile('01312345678'), isNull);
      expect(normalizeEgyptMobile('0101234567'), isNull);
    });

    test('national ID structure', () {
      final info = parseNationalId('29001010112345', now: DateTime(2026, 11, 27));
      expect(info, isNotNull);
      expect(info!.birthDate, DateTime(1990, 1, 1));
      expect(info.governorateName, 'القاهرة');
      expect(parseNationalId('29002300112345'), isNull, reason: 'Feb 30');
      expect(parseNationalId('29001019912345'), isNull, reason: 'unknown governorate');
      expect(parseNationalId('19001010112345'), isNull, reason: 'bad century digit');
      expect(parseNationalId('3990101011234'), isNull, reason: '13 digits');
    });
  });

  group('MockAuthRepository', () {
    late MockAuthRepository repo;

    setUp(() => repo = MockAuthRepository(latency: Duration.zero));

    test('register, then the same identity signs in to client but not staff', () async {
      final otp = await _captureOtp(() => repo.requestOtp('01055555555', OtpPurpose.register));
      final ticket = await repo.verifyOtp('01055555555', otp, OtpPurpose.register);
      final account = await repo.register(
        ticket: ticket,
        name: 'عميل',
        password: 'password123',
        initialRole: AppRole.client,
      );
      expect(account.roles, {AppRole.client: RoleStatus.pendingReview});
      expect(EntityCode.isValid(account.referralCode, expected: EntityPrefix.ref), isTrue);

      expect((await repo.login('01055555555', 'password123', AppSurface.client)).id, account.id);
      expect(() => repo.login('01055555555', 'password123', AppSurface.staff), throwsA(isA<AuthException>()));
      expect(() => repo.login('01055555555', 'password123', AppSurface.provider), throwsA(isA<AuthException>()));
    });

    test('OTP is invalidated after 5 wrong attempts', () async {
      final otp = await _captureOtp(() => repo.requestOtp('01066666666', OtpPurpose.register));
      final wrong = otp == '000000' ? '111111' : '000000';
      for (var i = 0; i < MockAuthRepository.maxOtpAttempts; i++) {
        await expectLater(repo.verifyOtp('01066666666', wrong, OtpPurpose.register), throwsA(isA<AuthException>()));
      }
      await expectLater(repo.verifyOtp('01066666666', otp, OtpPurpose.register), throwsA(isA<AuthException>()));
    });

    test('account locks after repeated wrong passwords', () async {
      for (var i = 0; i < MockAuthRepository.maxLoginAttempts; i++) {
        await expectLater(repo.login('01000000003', 'wrong-pass', AppSurface.client), throwsA(isA<AuthException>()));
      }
      final correct = devSeedPasswordFor('+201000000003');
      await expectLater(
        repo.login('01000000003', correct, AppSurface.client),
        throwsA(predicate((e) => e is AuthException && e.messageAr.contains('مقفول'))),
      );
    });

    test('referral codes are checked against existing accounts', () async {
      await expectLater(repo.validateReferralCode('REF-2345678'), throwsA(isA<AuthException>()));
      final account = await repo.login('01000000003', devSeedPasswordFor('+201000000003'), AppSurface.provider);
      await repo.validateReferralCode(account.referralCode.toLowerCase());
    });
  });
}

/// Runs [action] and returns the OTP the mock printed to the debug console.
Future<String> _captureOtp(Future<void> Function() action) async {
  String? code;
  final original = debugPrint;
  debugPrint = (String? message, {int? wrapWidth}) {
    final match = RegExp(r'\[DEV OTP\].*: (\d{6})$').firstMatch(message ?? '');
    if (match != null) code = match.group(1);
  };
  try {
    await action();
  } finally {
    debugPrint = original;
  }
  return code!;
}
