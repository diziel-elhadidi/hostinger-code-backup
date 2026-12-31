'use strict';
// loginpolicy.js — قرار واحد لكود الدخول، في مكان واحد يبان ويتختبر.
// قرار محمد 2026-12-31 (عبر main): «حساب المراجعة يطلب كود الدخول زيه زي أي حساب تاني».
//   قبل كده كان فيه استثناء لحسابات review_account (غير الأدوار المالية، أو مراجع) — اتشال.
// اللي فاضل معفيين:
//   ١) الحساب اللي عليه إعفاء مسجّل (users.login_code_exempt + السبب والتاريخ) — قرار موثّق على الحساب نفسه.
//   ٢) موظف أضاف إيميله في نفس الدخول (justAddedEmail) — الكود اتحقق منه في خطوة إضافة الإيميل.
// علامة review_account لوحدها مش سبب إعفاء، ولا الدور، ولا الأدوار المالية.

const EXEMPT_FALSE = ['', '0', 'false'];

function isExemptFlag(v) {
  return !!(v && !EXEMPT_FALSE.includes(String(v).trim().toLowerCase()));
}

// u: صف المستخدم · justAddedEmail: bool · staffRole: (role) => bool
function skipLoginCode(u, justAddedEmail, staffRole) {
  if (isExemptFlag(u && u.login_code_exempt)) return { skip: true, why: 'login_code_exempt' };
  const staff = typeof staffRole === 'function' ? !!staffRole(u && u.role) : false;
  if (justAddedEmail && !staff) return { skip: true, why: 'just_added_email' };
  return { skip: false, why: (u && u.review_account) ? 'review_account_needs_code' : '' };
}

module.exports = { skipLoginCode, isExemptFlag, EXEMPT_FALSE };
