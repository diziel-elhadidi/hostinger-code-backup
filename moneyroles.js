'use strict';
// 2026-12-15 (قرار محمد عبر Main): مصدر واحد لأدوار المال — لا قائمة مالية خامسة في أي ملف.
// قاعدة التنفيذ: التوحيد ليس تغيير صلاحيات. كل قائمة هنا = نفس محتواها الحالي بالحرف، صفر إزالة وصفر إضافة.
// الفروق بين القوائم (المحاسب في READ ليس في APPROVE … إلخ) مسجلة كاقتراح منفصل، لا تُنفَّذ هنا.
// PERM-SINGLE-SOURCE (١ يناير ٢٠٢٧): القوايم انتقلت permissions.js (MONEY_LISTS) بالمحتوى والترتيب.
// الملف ده بقى واجهة توافق: كل مستدعي بيكمل يقرا نفس الأسماء ونفس القوايم — مصدر واحد برّه.
// القوايم بتتقرا وقت الاستخدام (getter) عشان الإقلاع مايعملش دورة require بين meta ↔ permissions.
const _P = () => require('./permissions');
const _list = (k) => () => (k === 'MONEY_ENTITIES' ? _P().MONEY_ENTITIES : _P().MONEY_LISTS[k]);
// إلزام التوثيق للأدوار المالية — مقفول افتراضيًا حتى قرار محمد (٣ من ٧ حسابات مالية غير مسجلة 2FA)
function money2faOn() {
  try {
    const S = require('./db').getSettings() || {};
    const v = S.money_2fa_enforce;
    return v === true || v === 1 || v === '1' || v === 'true';
  } catch (e) { return false; }
}
// 2026-12-15: المراجع المستقل ممنوع من الكيانات المالية الستة بالكامل (قراءة وكتابة)، وكل محاولة بتتسجل.
// بند 380 (2026-12-21): المراجع المستقل بيقرأ الماليات كلها، وممنوع من الكتابة (الكتابة ممنوعة في server.js).
function reviewerSee(entity, u) {
  const e = String(entity || '');
  if (!_P().MONEY_ENTITIES.includes(e)) return true;
  try { require('./db').audit(u && u.username, 'reviewer_money_read', e, '', { path: 'moneyroles' }); } catch (e2) {}
  return true;
}
function blocksReviewer(entity) { return _P().MONEY_ENTITIES.includes(String(entity || '')); }

// الاتحاد — للعرض والتحليل فقط، لا يتحكم في وصول
function union() {
  const s = new Set();
  const M = _P().MONEY_LISTS;
  for (const l of [M.APPROVE, M.READ, M.PRICING, M.FINANCE, M.TRANSFER_APPROVE, M.TRANSFER_SEE, M.PAY_CHANNEL]) for (const r of l) s.add(r);
  return [...s];
}
module.exports = { money2faOn, reviewerSee, blocksReviewer, union };
// كل قايمة بتتقرا من الجدول الواحد وقت النداء — نفس الاسم، نفس النوع (مصفوفة).
for (const k of ['APPROVE', 'READ', 'PRICING', 'FINANCE', 'TRANSFER_APPROVE', 'TRANSFER_SEE', 'PAY_CHANNEL', 'MONEY_ENTITIES', 'MONEY_2FA']) {
  Object.defineProperty(module.exports, k, { enumerable: true, get: _list(k) });
}
