'use strict';
// UJ-AUTH-05 (2026-12-22): حاجز التحقق على العمليات الحساسة — وحدة مستقلة بدون db عشان تتختبر لوحدها.
// القاعدة (قرار محمد عبر main 2026-12-21): التحقق لا يمنع الدخول — يمنع العمليات الحساسة بس.
// «متحقق» = إيميل مؤكد أو موبايل مؤكد. غير كده: تحويل فلوس · صرف مورد · اعتماد/إقفال · تعديل مالي · صلاحيات.
// UJ-AUTH-05: الحارس كان بيقارن p[0] بس، والعمليات الحساسة الحقيقية بتقع في آخر المسار
// (POST /api/operations/:code/settle · /api/ledger/:id/approve) → بقى يطابق أي مقطع في المسار.
// وضفنا void و revoke: إبطال مستند/دفعة وإلغاء جلسة/صلاحية نفس خطورة الاعتماد والتسوية.
const VERIFY_SENSITIVE = [
  ['wallet', ['POST', 'PUT', 'DELETE']], ['payout', ['POST', 'PUT']], ['transfer', ['POST', 'PUT']],
  ['settle', ['POST', 'PUT']], ['unsettle', ['POST', 'PUT']],   // 2026-12-22: عكس التسوية نفس خطورتها
  ['approve', ['POST', 'PUT']], ['reject', ['POST', 'PUT']], ['close', ['POST', 'PUT']],
  ['void', ['POST', 'PUT', 'DELETE']], ['revoke', ['POST', 'PUT', 'DELETE']],   // UJ-AUTH-05
  ['itperms', ['POST', 'PUT', 'DELETE']], ['users', ['POST', 'PUT', 'DELETE']], ['pricing', ['PUT']],
];
const VERIFY_MSG = 'لازم تأكيد حسابك الأول (إيميل أو موبايل) قبل العملية دي. افتح «حسابي» واضغط «تأكيد الحساب».';

function isVerified(u) {
  if (!u) return true;
  return Number(u.email_verified) === 1 || Number(u.phone_verified) === 1;
}

function verifyGate(u, p, method) {
  if (!u || isVerified(u)) return null;
  const segs = (p || []).map((x) => String(x == null ? '' : x).toLowerCase());
  const m = String(method || '').toUpperCase();
  const hit = VERIFY_SENSITIVE.find((x) => x[1].includes(m) && (segs[0] === x[0] || segs.includes(x[0])));
  return hit ? { need_verify: true, msg: VERIFY_MSG } : null;
}

module.exports = { VERIFY_SENSITIVE, VERIFY_MSG, isVerified, verifyGate };
