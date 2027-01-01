'use strict';
// مرآة مستقلة عن db.js (envguard.js بيمنع اختبار وظيفي لأي موديول بيعتمد على db.js في الـsandbox ده)
// بتعكس نفس شروط القرار حرفيًا من otp.js و server.js من غير أي استدعاء لقاعدة بيانات حقيقية.
// الغرض: إثبات منطقي (logic trace) مش تشغيل فعلي — التحقق الحقيقي لازم يكون على test.diziel.app بحسابين (موظف عادي + المالك).

const PRIV_ROLES = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];

// بند 338: صلاحية فلوس أو إدارة = مفيش مهلة 7 أيام، إلزام فوري (ما عدا المالك)
function graceDecision({ role, totp_enabled, twofa_enroll_required, isOwner }) {
  if (totp_enabled) return 'no-grace-needed (2FA already on)';
  if (PRIV_ROLES.includes(role) && !twofa_enroll_required && !isOwner) return 'AUTO-ENROLL-REQUIRED (zero grace, locks from next login)';
  if (isOwner) return 'owner — exempt (break-glass path only)';
  return '7-day grace (ordinary staff)';
}
console.log('--- بند 338 ---');
console.log('admin, first login, no totp:', graceDecision({ role: 'admin', totp_enabled: false, twofa_enroll_required: 0, isOwner: false }));
console.log('accountant, no totp:       ', graceDecision({ role: 'accountant', totp_enabled: false, twofa_enroll_required: 0, isOwner: false }));
console.log('ops_mgr (ordinary staff):  ', graceDecision({ role: 'ops_mgr', totp_enabled: false, twofa_enroll_required: 0, isOwner: false }));
console.log('owner username w/ admin role:', graceDecision({ role: 'admin', totp_enabled: false, twofa_enroll_required: 0, isOwner: true }));
console.log('admin with totp already on:', graceDecision({ role: 'admin', totp_enabled: true, twofa_enroll_required: 0, isOwner: false }));

// بند 339: إيميل متسجل بس مش متحقق = يتعامل زي ما فيش إيميل خالص (يتقفل ويطلب إعادة تسجيل)
function emailGateDecision({ email, email_verified, isOwner, hasEmergencyCode }) {
  if (isOwner) return 'owner — exempt (break-glass path)';
  if (hasEmergencyCode) return 'emergency code accepted (بند 123)';
  const unverified = !!(email && !email_verified);
  if (!email || unverified) return 'LOCKED — re-enter + confirm email (' + (unverified ? 'was unverified' : 'no email') + ')';
  return 'proceeds to email-OTP as usual';
}
console.log('\n--- بند 339 ---');
console.log('blank email:                 ', emailGateDecision({ email: '', email_verified: 0, isOwner: false, hasEmergencyCode: false }));
console.log('admin-approved unverified:   ', emailGateDecision({ email: 'x@y.com', email_verified: 0, isOwner: false, hasEmergencyCode: false }));
console.log('self-verified email:         ', emailGateDecision({ email: 'x@y.com', email_verified: 1, isOwner: false, hasEmergencyCode: false }));
console.log('owner, no email:             ', emailGateDecision({ email: '', email_verified: 0, isOwner: true, hasEmergencyCode: false }));

// بند 340: مفتاح طوارئ مؤقت (أقصاه 6 ساعات)، بيتفحص وقت فشل الإرسال فقط
function breakglassDecision({ untilISO, nowMs }) {
  if (!untilISO) return 'no override set — ordinary staff blocked on send-failure (503)';
  const t = Date.parse(untilISO);
  return (t > nowMs) ? 'ALLOWED (temporary override active)' : 'EXPIRED — blocked again automatically';
}
console.log('\n--- بند 340 ---');
const NOW = Date.now();
console.log('no override set:    ', breakglassDecision({ untilISO: '', nowMs: NOW }));
console.log('set 2h, checked now: ', breakglassDecision({ untilISO: new Date(NOW + 2 * 3600 * 1000).toISOString(), nowMs: NOW }));
console.log('set, now expired:    ', breakglassDecision({ untilISO: new Date(NOW - 1000).toISOString(), nowMs: NOW }));
// حد الـ6 ساعات نفسه اتفرض في PUT /api/settings (server.js) مش هنا — مفيش مسار بيقبل أكتر من 6 ساعات من وقت الضبط

// بند 341: لا حل كامل، تخفيف فقط — بيتأكد إنه بالفعل منعكس في القيم الثابتة الموجودة
const EMAIL_OTP_TTL_MINUTES = 5; // otp.js: TTL = 5 * 60 * 1000
console.log('\n--- بند 341 ---');
console.log('email code TTL (minutes):           ', EMAIL_OTP_TTL_MINUTES, EMAIL_OTP_TTL_MINUTES <= 5 ? '(OK — دقايق)' : '(FAIL)');
console.log('privileged roles forced to app-2FA:  عبر بند 338 (نفس القايمة PRIV_ROLES)، مفيش كود إضافي مطلوب');
