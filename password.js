'use strict';
// سياسة كلمات المرور. موظفو ديزل (أدمن ومدير ومحاسب وغيرهم) ليهم سياسة أقوى من العملاء والسواقين،
// وأي موظف بيدخل بكلمة ضعيفة بتتعلّم "لازم يغيّرها" في نفس اللحظة (من غير ما حد يعرف كلمته).
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '0123456789', '11111111', '00000000', '12341234', '87654321',
  'password', 'password1', 'password123', 'passw0rd', 'admin123', 'admin1234', 'administrator', 'admin@123', 'admin@1234', 'qwertyui', 'qwerty123', 'qwertyuiop',
  'abc12345', 'abcd1234', 'iloveyou', 'welcome1', 'welcome123', 'letmein1', 'changeme', 'changeme1', 'diziel123', 'diziel1234', 'diziel@123', 'diziel2026', 'diziel2025', 'ديزل123', 'ديزل1234',
  'azerty123', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'p@ssw0rd', 'p@ssword', 'test1234', 'user1234', 'asdf1234', 'asdfghjk', 'a1234567', 'aa123456', 'aaaaaaaa'
]);
const SEQ = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm', '9876543210'];
// بند CLIENT-PW-POLICY-TWO-SOURCES (٢٩ ديسمبر): الحد من pwpolicy.cfg() — المصدر الوحيد اللي بيغذي
// /api/public والتحقق مع بعض. الأرقام الافتراضية ١٢ ستاف / ٦ عميل وبتتغير من الإعدادات.
const PWP = require('./pwpolicy');

function hasSequence(pw) {
  const p = pw.toLowerCase();
  for (const s of SEQ) for (let i = 0; i + 6 <= s.length; i++) if (p.includes(s.slice(i, i + 6))) return true;   // 6 حروف متتالية فأكثر
  return false;
}
function classes(pw) { return [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length; }

// بيرجّع نص السبب بالعربي لو الكلمة ضعيفة، أو null لو مقبولة.
// ctx: { staff, username, phone, name } للمقارنة بالبيانات الشخصية.
function weakReason(pw, ctx = {}) {
  const p = String(pw ?? ''); const min = PWP.minFor(ctx.staff ? 'staff' : 'client');
  if (p.length < min) return `كلمة المرور ${min} أحرف على الأقل`;
  const lower = p.toLowerCase();
  if (COMMON.has(lower)) return 'كلمة المرور هذه شائعة ويسهل تخمينها. اختر غيرها';
  if (/^(.)\1+$/.test(p)) return 'كلمة المرور حرف واحد متكرر';
  const own = [ctx.username, ctx.phone, ctx.name].map((x) => String(x || '').toLowerCase().replace(/\s+/g, '')).filter((x) => x.length >= 4);
  if (own.some((x) => lower.replace(/\s+/g, '').includes(x))) return 'كلمة المرور فيها اسمك أو رقمك. اختار غيرها';
  if (ctx.staff) {
    if (/^\d+$/.test(p)) return 'كلمة مرور الموظفين مينفعش تكون أرقام بس';
    if (classes(p) < 3) return 'كلمة مرور الموظفين لازم فيها 3 أنواع من: حروف صغيرة، حروف كبيرة، أرقام، رموز';
    if (hasSequence(p)) return 'كلمة المرور فيها تسلسل سهل (مثل 123456 أو abcdef أو qwerty)';
  } else if (/^\d+$/.test(p) && hasSequence(p)) return 'كلمة المرور أرقام متسلسلة سهلة';
  return null;
}
// حسابات موظفي ديزل = كل شيء غير حسابات الأطراف (عميل/مورد، سائق، متقدم، وكيل)
const isStaffRole = (role) => !['portal', 'driver', 'applicant'].includes(role);   // 2026-12-29 (قرار محمد): الوكيل بيتعامل كموظف — ١٦

// توافق للخلف: اللي لسه بيقرا password.STAFF_MIN/USER_MIN بياخد الرقم الحالي من الإعدادات،
// مش ثابت قديم — عشان مايبقاش فيه مصدر تاني للأرقام.
const exportsObj = { weakReason, isStaffRole };
Object.defineProperty(exportsObj, 'STAFF_MIN', { enumerable: true, get: () => PWP.cfg().staff });
Object.defineProperty(exportsObj, 'USER_MIN', { enumerable: true, get: () => PWP.cfg().partner });
module.exports = exportsObj;
