'use strict';
// بند ٣٤٦ — دخول المالك بجوجل ما يعتمدش على أمان حساب جوجل لوحده.
// المشكلة: مسار جوجل كان بيسأل بس «هل عليه تطبيق توثيق؟»؛ لو المالك/مدير النظام لسه ما فعّلش
// التوثيق جوه النظام، الدخول بجوجل كان بيعتمد على 2FA بتاع جوجل (برة سيطرتنا) ويدخل على طول.
// القاعدة هنا: المالك ومدير النظام/التنفيذي لازم يكون عندهم توثيق بخطوتين جوه النظام (TOTP)،
// ومهما كان — الدخول بجوجل ما بيتخطاش كود التطبيق. الستاف العادي زي ما هو (من غير كسر مسار شغله).
const PRIV = ['admin', 'executive'];

function roleOf(u) {
  try { const R = require('./roles'); const v = R.view(u); return String((v && v.role) || ''); } catch (e) { return String((u && u.role) || ''); }
}

// check({ user, totpEnabled, trusted, isOwner }) → { allow, code, message, enroll }
//   trusted: الجهاز موثوق بكوكي dtd (نجح كود التطبيق قبل كده على نفس الجهاز)
function check(o) {
  const user = (o && o.user) || {};
  const totp = !!(o && o.totpEnabled);
  const trusted = !!(o && o.trusted);
  const isOwner = !!(o && o.isOwner);
  const role = roleOf(user);
  if (totp) {
    if (trusted) return { allow: true, code: 'ok_trusted' };
    return { allow: false, code: 'needs_2fa', message: 'حسابك عليه تطبيق توثيق: ادخل بالموبايل/اسم المستخدم وكلمة المرور وكود التطبيق (جوجل لا يتخطى التحقق بخطوتين).' };
  }
  if (isOwner || PRIV.includes(role)) {
    return {
      allow: false, code: 'enroll_2fa', enroll: true,
      message: 'دخول المالك/الإدارة بجوجل مش بيكفي لوحده: فعّل التحقق بخطوتين جوه النظام الأول (ملفي → التحقق بخطوتين)، وبعدها ادخل بجوجل أو بالباسورد وكود التطبيق.',
    };
  }
  return { allow: true, code: 'ok_staff' };
}

module.exports = { check, PRIV };
