'use strict';
// 2026-12-15 (قرار محمد عبر Main): مصدر واحد لأدوار المال — مفيش قايمة مالية خامسة في أي ملف.
// قاعدة التنفيذ: التوحيد مش تغيير صلاحيات. كل قايمة هنا = نفس محتواها الحالي بالحرف، صفر إزالة وصفر إضافة.
// الفروق بين القوايم (المحاسب في READ مش في APPROVE … إلخ) مسجلة كاقتراح منفصل، مش بتتنفذ هنا.
// اعتماد فلوس (زي moneyroles الأصلي)
const APPROVE = ['admin', 'acc_mgr', 'fin_mgr'];
// قراءة الماليات (زي moneyroles الأصلي)
const READ = ['admin', 'acc_mgr', 'fin_mgr', 'executive'];
// سلطة التسعير والخصومات
const PRICING = ['admin', 'fin_mgr'];
// القوايم الفعلية لكل مستهلك — منقولة بالحرف من مكانها القديم، عشان التوحيد مايغيّرش سلوك
// meta.js FINANCE — يرون كل الماليات
const FINANCE = ['admin', 'executive', 'accountant', 'fin_mgr'];
// paytransfer.js ACC_ROLES
const TRANSFER_APPROVE = ['admin', 'executive', 'accountant', 'acc_mgr'];
// paytransfer.js SEE_ROLES
const TRANSFER_SEE = ['admin', 'executive', 'accountant', 'acc_mgr', 'operations', 'ops_mgr'];
// payments.js CH_ROLES
const PAY_CHANNEL = ['admin', 'executive', 'accountant', 'acc_mgr', 'sales_mgr'];
const MONEY_ENTITIES = ['custody', 'ledger', 'shortages', 'rent_bills', 'tax_payments', 'expenses'];
// إلزام التوثيق للأدوار المالية — مقفول افتراضيًا لحد قرار محمد (٣ من ٧ حسابات مالية مش مسجلة 2FA)
const MONEY_2FA = ['admin', 'executive', 'fin_mgr', 'accountant', 'acc_mgr'];
function money2faOn() {
  try {
    const S = require('./db').getSettings() || {};
    const v = S.money_2fa_enforce;
    return v === true || v === 1 || v === '1' || v === 'true';
  } catch (e) { return false; }
}
// 2026-12-15: المراجع المستقل ممنوع من الكيانات المالية الستة بالكامل (قراءة وكتابة)، وكل محاولة بتتسجل.
function reviewerSee(entity, u) {
  if (!MONEY_ENTITIES.includes(String(entity || ''))) return true;
  try { require('./db').audit(u && u.username, 'reviewer_money_denied', String(entity || ''), '', { path: 'moneyroles' }); } catch (e) {}
  return false;
}
function blocksReviewer(entity) { return MONEY_ENTITIES.includes(String(entity || '')); }

// الاتحاد — للعرض والتحليل بس، مش بيتحكم في وصول
function union() {
  const s = new Set();
  for (const l of [APPROVE, READ, PRICING, FINANCE, TRANSFER_APPROVE, TRANSFER_SEE, PAY_CHANNEL]) for (const r of l) s.add(r);
  return [...s];
}
module.exports = { APPROVE, READ, PRICING, FINANCE, TRANSFER_APPROVE, TRANSFER_SEE, PAY_CHANNEL, MONEY_ENTITIES, MONEY_2FA, money2faOn, reviewerSee, blocksReviewer, union };
