import 'dart:math';

import 'package:flutter/foundation.dart';

import '../codes/entity_code.dart';
import '../models/account.dart';
import '../validation/egypt.dart';
import 'auth_repository.dart';
import 'dev_seed.dart';

/// In-memory stand-in for the backend until the API exists. Development only:
/// it refuses to run in release builds, and it prints OTPs to the debug
/// console instead of sending them.
class MockAuthRepository implements AuthRepository {
  MockAuthRepository({Duration latency = const Duration(milliseconds: 400)}) : _latency = latency {
    if (kReleaseMode) {
      throw StateError('MockAuthRepository must never run in a release build.');
    }
    for (final seed in devSeedAccounts) {
      _accounts[seed.account.phone] = seed.account;
      _passwords[seed.account.phone] = seed.password;
    }
  }

  static const maxOtpAttempts = 5;
  static const maxLoginAttempts = 5;
  static const otpTtl = Duration(minutes: 5);
  static const lockout = Duration(minutes: 15);

  final Duration _latency;
  final _random = Random.secure();
  final _accounts = <String, UserAccount>{};
  // Plain text only because this is an in-memory mock. The server stores argon2/bcrypt hashes.
  final _passwords = <String, String>{};
  final _otps = <String, _PendingOtp>{};
  final _tickets = <String, _Ticket>{};
  final _failedLogins = <String, int>{};
  final _lockedUntil = <String, DateTime>{};

  @override
  bool get usesOtp => true;

  @override
  bool get canResetPassword => true;

  /// The last OTP issued for a phone and purpose, so debug builds can show it
  /// on screen (some phones hide app logs). Never available in release.
  String? devOtpFor(String phone, OtpPurpose purpose) {
    final p = normalizeEgyptMobile(phone);
    return p == null ? null : _otps['$p/${purpose.name}']?.code;
  }

  /// Employee roles waiting for a phone that has no account yet.
  final _pendingEmployeeRoles = <String, Set<AppRole>>{};

  Future<void> _delay() => Future<void>.delayed(_latency);

  /// Called by the team service when an employer invites this phone.
  void grantEmployeeRole(String phone, AppRole role) {
    final account = _accounts[phone];
    if (account == null) {
      _pendingEmployeeRoles.putIfAbsent(phone, () => {}).add(role);
    } else {
      _accounts[phone] = account.copyWith(roles: {...account.roles, role: RoleStatus.active});
    }
  }

  void revokeEmployeeRole(String phone, AppRole role) {
    _pendingEmployeeRoles[phone]?.remove(role);
    final account = _accounts[phone];
    if (account != null) {
      _accounts[phone] = account.copyWith(roles: Map.of(account.roles)..remove(role));
    }
  }

  String _phoneOrThrow(String input) =>
      normalizeEgyptMobile(input) ?? (throw const AuthException('رقم الموبايل مش صحيح'));

  @override
  Future<void> validateReferralCode(String code) async {
    await _delay();
    final normalized = EntityCode.normalize(code);
    final exists = _accounts.values.any((a) => a.referralCode == normalized);
    if (!EntityCode.isValid(normalized, expected: EntityPrefix.ref) || !exists) {
      throw const AuthException('كود الإحالة مش موجود. راجعه أو كمّل من غيره');
    }
  }

  @override
  Future<void> requestOtp(String phone, OtpPurpose purpose) async {
    await _delay();
    final p = _phoneOrThrow(phone);
    final exists = _accounts.containsKey(p);
    if (purpose == OtpPurpose.register && exists) {
      throw const AuthException('الرقم ده مسجل بحساب. ادخل بكلمة السر أو استرجعها');
    }
    if (purpose == OtpPurpose.resetPassword && !exists) {
      // A real server answers the same way in both cases so phone numbers can't be enumerated.
      return;
    }
    final code = List.generate(6, (_) => _random.nextInt(10)).join();
    _otps['$p/${purpose.name}'] = _PendingOtp(code, DateTime.now().add(otpTtl));
    debugPrint('[DEV OTP] $p (${purpose.name}): $code');
  }

  @override
  Future<String> verifyOtp(String phone, String otp, OtpPurpose purpose) async {
    await _delay();
    final p = _phoneOrThrow(phone);
    final key = '$p/${purpose.name}';
    final pending = _otps[key];
    if (pending == null || DateTime.now().isAfter(pending.expiresAt)) {
      _otps.remove(key);
      throw const AuthException('الكود انتهى. اطلب كود جديد');
    }
    if (pending.code != normalizeDigits(otp.trim())) {
      pending.attempts++;
      if (pending.attempts >= maxOtpAttempts) {
        _otps.remove(key);
        throw const AuthException('محاولات كتير غلط. اطلب كود جديد');
      }
      throw AuthException('الكود غلط. فاضل ${maxOtpAttempts - pending.attempts} محاولات');
    }
    _otps.remove(key);
    final ticket = List.generate(24, (_) => _random.nextInt(16).toRadixString(16)).join();
    _tickets[ticket] = _Ticket(p, purpose);
    return ticket;
  }

  _Ticket _takeTicket(String ticket, OtpPurpose purpose) {
    final t = _tickets.remove(ticket);
    if (t == null || t.purpose != purpose) {
      throw const AuthException('انتهت خطوة التحقق. ابدأ من الأول');
    }
    return t;
  }

  @override
  Future<UserAccount> register({
    required String ticket,
    required String name,
    required String password,
    required AppRole initialRole,
    String? referralCode,
    String? address,
  }) async {
    await _delay();
    if (initialRole.isStaff) {
      throw const AuthException('حسابات الموظفين بيضيفها الأدمن بس');
    }
    final error = validatePassword(password);
    if (error != null) throw AuthException(error);
    final t = _takeTicket(ticket, OtpPurpose.register);
    final account = UserAccount(
      id: EntityCode.generate(switch (initialRole) {
        AppRole.driver => EntityPrefix.drv,
        AppRole.owner => EntityPrefix.own,
        AppRole.agent => EntityPrefix.agt,
        _ => EntityPrefix.clt,
      }),
      phone: t.phone,
      name: name.trim(),
      roles: {
        initialRole: RoleStatus.pendingReview,
        // An invited employee is already vouched for by the employer.
        for (final r in _pendingEmployeeRoles.remove(t.phone) ?? const <AppRole>{}) r: RoleStatus.active,
      },
      referralCode: EntityCode.generate(EntityPrefix.ref),
    );
    _accounts[t.phone] = account;
    _passwords[t.phone] = password;
    if (referralCode != null && referralCode.isNotEmpty) {
      debugPrint('[DEV] referral ${EntityCode.normalize(referralCode)} linked as pending for ${t.phone}');
    }
    return account;
  }

  @override
  Future<UserAccount> login(String phone, String password, AppSurface surface, {String? code, bool totp = false}) async {
    await _delay();
    final p = _phoneOrThrow(phone);
    final locked = _lockedUntil[p];
    if (locked != null && DateTime.now().isBefore(locked)) {
      throw const AuthException('الحساب مقفول مؤقتاً بسبب محاولات غلط كتير. جرّب بعد ربع ساعة');
    }
    final account = _accounts[p];
    if (account == null || _passwords[p] != password) {
      final failures = (_failedLogins[p] ?? 0) + 1;
      _failedLogins[p] = failures;
      if (failures >= maxLoginAttempts) {
        _lockedUntil[p] = DateTime.now().add(lockout);
        _failedLogins.remove(p);
      }
      throw const AuthException('رقم الموبايل أو كلمة السر غلط');
    }
    _failedLogins.remove(p);
    if (surface == AppSurface.staff ? !account.isStaff : account.isStaff) {
      throw const AuthException('الحساب ده مش متاح في التطبيق ده');
    }
    if (account.rolesFor(surface).isEmpty) {
      throw const AuthException('ما عندكش دور في التطبيق ده. استخدم التطبيق التاني لحسابك');
    }
    return account;
  }

  @override
  Future<void> changePassword({required String oldPassword, required String newPassword}) async {
    await _delay();
    final error = validatePassword(newPassword);
    if (error != null) throw AuthException(error);
  }

  @override
  Future<void> resetPassword({required String ticket, required String newPassword}) async {
    await _delay();
    final error = validatePassword(newPassword);
    if (error != null) throw AuthException(error);
    final t = _takeTicket(ticket, OtpPurpose.resetPassword);
    _passwords[t.phone] = newPassword;
  }

  // Dev only: the mock forgets everything on restart, so its "token" just
  // names the phone. The real server issues random, revocable tokens.
  static const _devTokenPrefix = 'dev-device:';

  @override
  Future<String> issueDeviceToken(UserAccount account) async => '$_devTokenPrefix${account.phone}';

  @override
  Future<UserAccount> loginWithGoogle(String idToken, AppSurface surface) async {
    await _delay();
    throw const AuthException('الدخول بجوجل مش متاح في نسخة التطوير. ادخل بالموبايل وكلمة السر');
  }

  @override
  Future<UserAccount> loginWithDeviceToken(String token, AppSurface surface) async {
    await _delay();
    final account = token.startsWith(_devTokenPrefix) ? _accounts[token.substring(_devTokenPrefix.length)] : null;
    if (account == null) throw const AuthException('الدخول بالبصمة اتلغى. ادخل بكلمة السر مرة وفعّله تاني');
    if (surface == AppSurface.staff ? !account.isStaff : account.isStaff) {
      throw const AuthException('الحساب ده مش متاح في التطبيق ده');
    }
    return account;
  }

  @override
  Future<void> logout() async {}

  @override
  Future<void> deleteAccount() async {
    await Future<void>.delayed(_latency);
    _accounts.clear();
    _passwords.clear();
  }

  // شاشات الإيميل مالهاش دعوة بالوضع التجريبي: دي بتحتاج السيرفر.
  @override
  Future<EmailCodeSent> requestEmailLoginCode(String email) async =>
      throw const AuthException('الدخول بكود الإيميل محتاج سيرفر');

  @override
  Future<UserAccount> loginWithEmailCode(String email, String code, AppSurface surface) async =>
      throw const AuthException('الدخول بكود الإيميل محتاج سيرفر');

  @override
  Future<EmailCodeSent> signUpClient({
    required String name,
    required String phone,
    required String password,
    required String email,
    required String clientClass,
  }) async =>
      throw const AuthException('التسجيل محتاج سيرفر');

  @override
  Future<EmailCodeSent> resendSignupCode(String email) async => throw const AuthException('التسجيل محتاج سيرفر');

  @override
  Future<UserAccount> verifySignupCode({required String email, required String code, required AppSurface surface}) async =>
      throw const AuthException('التسجيل محتاج سيرفر');
}

class _PendingOtp {
  _PendingOtp(this.code, this.expiresAt);
  final String code;
  final DateTime expiresAt;
  int attempts = 0;
}

class _Ticket {
  _Ticket(this.phone, this.purpose);
  final String phone;
  final OtpPurpose purpose;
}

