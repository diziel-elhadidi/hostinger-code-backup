import '../models/account.dart';

enum OtpPurpose { register, resetPassword }

/// An error with a message ready to show the user, in Arabic.
class AuthException implements Exception {
  const AuthException(this.messageAr);
  final String messageAr;

  @override
  String toString() => 'AuthException: $messageAr';
}

/// The account still has the temporary password ops issued (drivers get one
/// when their account is created). The app asks for a new one right away.
class MustChangePasswordException extends AuthException {
  const MustChangePasswordException() : super('لازم تغيّر كلمة المرور المؤقتة الأول');
}

/// الحساب شغال على تطبيق تاني. ده مش خروج: الجلسة بتفضل زي ما هي،
/// والتطبيق بيعرض رسالة بس.
class WrongAppException extends AuthException {
  const WrongAppException(super.messageAr);
}

/// The server wants a 6-digit code before it lets this device in: a code it
/// e-mailed (new device) or, when [totp] is true, one from an authenticator app.
/// The login screen asks for it and calls [AuthRepository.login] again with it.
class NeedsLoginCodeException extends AuthException {
  const NeedsLoginCodeException(super.messageAr, {this.totp = false});
  final bool totp;
}

/// Where the server sent the 6-digit code, and how long before it can be
/// asked for again.
class EmailCodeSent {
  const EmailCodeSent({required this.maskedEmail, this.cooldownSeconds = 30});

  final String maskedEmail;
  final int cooldownSeconds;
}

/// Contract with the backend auth API. Every rule here (attempt limits, OTP
/// expiry, which app may sign in which role) is enforced by the server; the
/// apps never decide access on their own (spec §42.1).
abstract class AuthRepository {
  /// False when sign-up has no SMS code yet (diziel.app today: the admin's
  /// approval of the documents is the verification).
  bool get usesOtp;

  /// False when the server has no self-service reset (the admin resets it).
  bool get canResetPassword;

  /// Checks a referral code before the OTP is sent (spec §36.3). The link and
  /// any reward happen only after a successful OTP.
  Future<void> validateReferralCode(String code);

  Future<void> requestOtp(String phone, OtpPurpose purpose);

  /// Returns a one-time ticket that proves the phone was verified.
  Future<String> verifyOtp(String phone, String otp, OtpPurpose purpose);

  Future<UserAccount> register({
    required String ticket,
    required String name,
    required String password,
    required AppRole initialRole,
    String? referralCode,
    /// Governorate and area an agent will work in (the server requires it for agents).
    String? address,
  });

  /// [code] is the 6-digit code after a [NeedsLoginCodeException]; [totp] says
  /// which kind it is. With a code the server is asked to remember this device.
  Future<UserAccount> login(String phone, String password, AppSurface surface, {String? code, bool totp = false});

  Future<void> resetPassword({required String ticket, required String newPassword});

  /// Changes the password of the signed-in account (after
  /// [MustChangePasswordException]); the user signs in again with it.
  Future<void> changePassword({required String oldPassword, required String newPassword});

  /// Long-lived token for this device, issued after a password sign-in when
  /// the user turns on fingerprint/face login. Stored encrypted on the
  /// device; the password itself is never stored. The server can revoke it.
  Future<String> issueDeviceToken(UserAccount account);

  Future<UserAccount> loginWithDeviceToken(String token, AppSurface surface);

  /// Signs in with a Google ID token taken from google_sign_in. The server
  /// verifies the token (audience + signature + email) and returns the
  /// account; the app never creates a session from the token alone.
  Future<UserAccount> loginWithGoogle(String idToken, AppSurface surface);

  /// Sends a 6-digit code to [email] and says where it went. For a client the
  /// code is the whole sign-in: no password, no authenticator app.
  Future<EmailCodeSent> requestEmailLoginCode(String email);

  /// Signs in with the code sent by [requestEmailLoginCode].
  Future<UserAccount> loginWithEmailCode(String email, String code, AppSurface surface);

  /// Creates a client account. The server sends a code to [email] and opens no
  /// session until [verifySignupCode] passes.
  Future<EmailCodeSent> signUpClient({
    required String name,
    required String phone,
    required String password,
    required String email,
    required String clientClass,
  });

  Future<EmailCodeSent> resendSignupCode(String email);

  Future<UserAccount> verifySignupCode({required String email, required String code, required AppSurface surface});

  Future<void> logout();

  /// Deletes the signed-in account on the server (Google Play requirement).
  /// The app signs the user out after it. Throws [AuthException] when the
  /// server refuses or the endpoint is not there yet.
  Future<void> deleteAccount();
}

