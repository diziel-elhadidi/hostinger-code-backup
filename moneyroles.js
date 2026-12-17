'use strict';
// 2026-12-15 (قرار محمد عبر Main): مصدر واحد لأدوار المال — مفيش قايمة مالية خامسة في أي ملف.
// قاعدة التنفيذ: التوحيد مش تغيير صلاحيات. كل قايمة هنا = نفس محتواها الحالي بالحرف، صفر إزالة وصفر إضافة.
// الفروق بين القوايم (المحاسب في READ مش في APPROVE … إلخ) مسجلة كاقتراح منفصل، مش بتتنفذ هنا.
// القوايم في permtable.js (بند ٥٧) — منقولة بالحرف
const { APPROVE, READ, PRICING, FINANCE, TRANSFER_APPROVE, TRANSFER_SEE, PAY_CHANNEL, MONEY_ENTITIES, MONEY_2FA } = require('./permtable').MONEY;
// إلزام التوثيق للأدوار المالية — مقفول افتراضيًا لحد قرار محمد (٣ من ٧ حسابات مالية مش مسجلة 2FA)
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
