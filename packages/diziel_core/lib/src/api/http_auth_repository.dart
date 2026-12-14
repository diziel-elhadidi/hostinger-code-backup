import '../auth/auth_repository.dart';
import '../models/account.dart';
import '../validation/egypt.dart';
import 'api_client.dart';
import '../push/push_service.dart';

/// Sign-in and sign-up against diziel.app, with the same accounts as the
/// website (portal, driver, applicant). There is no SMS code: a new account
/// lands on "under review" and the admin approves it from the approvals page.
class HttpAuthRepository implements AuthRepository {
  HttpAuthRepository(this.api) {
    // تسجيل توكن الإشعارات بيمشي على نفس عميل الـAPI.
    PushTokens.attach(api);
  }

  final ApiClient api;

  @override
  bool get usesOtp => false;

  @override
  bool get canResetPassword => false;

  /// Converts `/api/meta` into the app's account model.
  UserAccount _accountFromMeta(Map<String, dynamic> meta) {
    final user = Map<String, dynamic>.from(meta['user'] as Map);
    final app = meta['app'] as String?;
    final applicant = meta['applicant'] == true;
    final status = applicant ? RoleStatus.pendingReview : RoleStatus.active;
    final roles = <AppRole, RoleStatus>{
      if (app == 'client') AppRole.client: status,
      if (app == 'supplier') AppRole.owner: status,
      if (app == 'driver') AppRole.driver: status,
      if (app == 'agent') AppRole.agent: status,
      // An agent whose account also has a client role (enabled by management) can switch to ordering transport for himself.
      if (app == 'agent' && !applicant && (user['modes'] as Map?)?['client'] == true) AppRole.agentClient: status,
    };
    final username = user['username'] as String? ?? '';
    return UserAccount(
      id: (user['party'] ?? user['driver'] ?? user['agent'] ?? username).toString(),
      phone: normalizeEgyptMobile(username) ?? username,
      name: (user['name'] ?? '').toString(),
      roles: roles,
      referralCode: '',
      isStaff: roles.isEmpty && !applicant,
    );
  }

  /// App areas (`X-App-Area`) each app may use. The server answers `wrong_app`
  /// with the account's own area; the partner app serves owners, drivers and
  /// agents (and applicants, whose area is `driver` or `client` until approved).
  static Set<String> _areasFor(AppSurface surface) =>
      surface == AppSurface.client ? const {'client'} : const {'supplier', 'driver', 'agent', 'client'};

  /// If [e] is the server's `wrong_app` answer naming an area this app serves,
  /// switches to it and returns true (the caller retries once).
  Future<bool> _switchArea(ApiException e, AppSurface surface) async {
    final other = e.body['app'];
    if (e.body['wrong_app'] != true || other is! String || other == api.area || !_areasFor(surface).contains(other)) return false;
    await api.setArea(other);
    return true;
  }

  Future<UserAccount> _me(AppSurface surface, {bool retried = false}) async {
    late final Map<String, dynamic> meta;
    try {
      meta = Map<String, dynamic>.from(await api.get('meta') as Map);
    } on ApiException catch (e) {
      if (!retried && await _switchArea(e, surface)) return _me(surface, retried: true);
      rethrow;
    }
    if ((meta['user'] as Map?)?['must_change'] == true) {
      throw const MustChangePasswordException();
    }
    final account = _accountFromMeta(meta);
    if (account.rolesFor(surface).isEmpty) {
      // مش خروج: الحساب شغال على تطبيق تاني. مسح الجلسة هنا كان بيطرد المستخدم
      // من كل أجهزته لمجرد إنه فتح التطبيق الغلط مرة.
      throw WrongAppException(surface == AppSurface.client
          ? 'الحساب ده مش حساب عميل. استخدم تطبيق ديزل شريك'
          : 'الحساب ده حساب عميل. استخدم تطبيق ديزل للعملاء');
    }
    return account;
  }

  /// التطبيق بيسترجع الجلسة المحفوظة عند الفتح (مش جزء من العقد، عشان
  /// التطبيقات اللي بتشتغل على بيانات وهمية ماتتأثرش).
  bool get canRestore => true;

  /// الجلسة المحفوظة → نداء `meta` واحد. نجح = الحساب؛ رجع 401 والسيرفر بيقول
  /// `session: invalid` = الجلسة انتهت (والـApiClient بيمسح الكوكي) فبترجّع
  /// `null`. أي فشل تاني (نت، ٥٠٢، مهلة) بيطلع استثناء: التطبيق بيعرض
  /// «جرّب تاني» بدل شاشة الدخول، والمستخدم مش بره.
  Future<UserAccount?> restoreSession(AppSurface surface) async {
    if (await api.session == null) return null;
    try {
      return await _me(surface);
    } on ApiException catch (e) {
      if (e.status == 401 && e.body['session'] == 'invalid') return null;
      if (e.status == 403 && e.body['wrong_app'] == true) return null;
      rethrow;
    } on WrongAppException {
      return null;
    } on MustChangePasswordException {
      return null;
    }
  }

  @override
  Future<UserAccount> login(String phone, String password, AppSurface surface, {String? code, bool totp = false, bool retried = false}) async {
    // A phone app stays signed in like any mobile app: ask the server for the
    // long session ("remember this device") on every sign-in.
    final body = <String, dynamic>{'username': normalizeLoginId(phone) ?? normalizeDigits(phone.trim()), 'password': password, 'remember': 1};
    if (code != null && code.trim().isNotEmpty) {
      body[totp ? 'code' : 'otp'] = normalizeDigits(code.trim());
    }
    try {
      await api.post('login', body);
    } on ApiException catch (e) {
      if (!retried && await _switchArea(e, surface)) return login(phone, password, surface, code: code, totp: totp, retried: true);
      if (e.body['need2fa'] == true || e.body['need_email_otp'] == true) {
        throw NeedsLoginCodeException(e.messageAr, totp: e.body['need2fa'] == true);
      }
      rethrow;
    }
    return _me(surface);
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
    final kind = switch (initialRole) {
      AppRole.driver => 'driver',
      AppRole.owner => 'supplier',
      AppRole.agent => 'agent',
      _ => 'client',
    };
    // An applicant's area is `driver` for drivers and `client` for everyone else until approved.
    await api.setArea(kind == 'driver' ? 'driver' : 'client');
    // Without OTP the "ticket" is simply the phone entered in step one.
    await api.post('signup', {
      'kind': kind,
      'name': name.trim(),
      'phone': ticket,
      'password': password,
      if (referralCode != null && referralCode.trim().isNotEmpty) 'agent': referralCode.trim(),
      if (address != null && address.trim().isNotEmpty) 'address': address.trim(),
    });
    return _me(initialRole == AppRole.client ? AppSurface.client : AppSurface.provider);
  }

  @override
  Future<String> issueDeviceToken(UserAccount account) async =>
      await api.session ?? (throw const AuthException('سجّل الدخول الأول'));

  @override
  Future<UserAccount> loginWithGoogle(String idToken, AppSurface surface) async {
    await api.post('login/google', {'id_token': idToken, 'remember': 1});
    return _me(surface);
  }

  @override
  Future<UserAccount> loginWithDeviceToken(String token, AppSurface surface) async {
    await api.setSession(token);
    try {
      return await _me(surface);
    } on ApiException catch (e) {
      if (e.status == 401) throw const AuthException('الجلسة خلصت. ادخل بكلمة السر مرة وفعّل البصمة تاني');
      rethrow;
    }
  }

  @override
  Future<void> changePassword({required String oldPassword, required String newPassword}) async {
    await api.post('password', {'old': oldPassword, 'new': newPassword});
  }

  @override
  Future<void> deleteAccount() async {
    await api.post('account/delete', {'confirm': 'DELETE'});
  }

  @override
  Future<void> logout() async {
    try {
      await api.post('logout');
    } catch (_) {}
    await api.setSession(null);
  }

  @override
  Future<EmailCodeSent> requestEmailLoginCode(String email) async {
    final body = await api.post('login/email', {'email': email.trim()});
    return _codeSent(body, email);
  }

  @override
  Future<UserAccount> loginWithEmailCode(String email, String code, AppSurface surface) async {
    try {
      await api.post('login/email/verify', {'email': email.trim(), 'code': normalizeDigits(code.trim())});
    } on ApiException catch (e) {
      if (e.body['need2fa'] == true || e.body['need_email_otp'] == true) {
        throw NeedsLoginCodeException(e.messageAr, totp: e.body['need2fa'] == true);
      }
      rethrow;
    }
    return _me(surface);
  }

  @override
  Future<EmailCodeSent> signUpClient({
    required String name,
    required String phone,
    required String password,
    required String email,
    required String clientClass,
  }) async {
    await api.setArea('client');
    final body = await api.post('signup', {
      'kind': 'client',
      'name': name.trim(),
      'phone': normalizeEgyptMobile(phone) ?? normalizeDigits(phone.trim()),
      'password': password,
      'email': email.trim(),
      'client_class': clientClass,
    });
    return _codeSent(body, email);
  }

  @override
  Future<EmailCodeSent> resendSignupCode(String email) async {
    final body = await api.post('signup/resend', {'email': email.trim()});
    return _codeSent(body, email);
  }

  @override
  Future<UserAccount> verifySignupCode({required String email, required String code, required AppSurface surface}) async {
    await api.post('signup/verify', {'email': email.trim(), 'code': normalizeDigits(code.trim())});
    return _me(surface);
  }

  /// The server answers with the masked address and the resend cooldown.
  EmailCodeSent _codeSent(dynamic body, String email) {
    final map = body is Map ? Map<String, dynamic>.from(body) : const <String, dynamic>{};
    final masked = map['email'];
    final cooldown = map['cooldown'];
    return EmailCodeSent(
      maskedEmail: masked is String && masked.isNotEmpty ? masked : email,
      cooldownSeconds: cooldown is num ? cooldown.toInt() : 30,
    );
  }

  // Not offered by the server today.
  @override
  Future<void> validateReferralCode(String code) async {}

  @override
  Future<void> requestOtp(String phone, OtpPurpose purpose) async =>
      throw const AuthException('استرجاع كلمة السر من خلال فريق ديزل على الواتساب');

  @override
  Future<String> verifyOtp(String phone, String otp, OtpPurpose purpose) async =>
      throw const AuthException('مفيش كود تحقق حالياً');

  @override
  Future<void> resetPassword({required String ticket, required String newPassword}) async =>
      throw const AuthException('استرجاع كلمة السر من خلال فريق ديزل على الواتساب');
}

