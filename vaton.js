'use strict';
// vaton.js — السويتش العام للضريبة (قرار محمد ٢٢ ديسمبر ٢٠٢٦، رسالة الضريبة):
//   «الضريبة سؤال أيوه/لأ على كل بوليصة، والافتراضي لأ. مفيش ١٤٪ بتتضاف في أي مكان إلا لو اتختار أيوه.»
// مفتاح واحد: settings.vat_registered. غايب أو أي حاجة غير true ⇒ الضريبة صفر.
// كل مسارات الحساب (الفاتورة · الدفتر · البوليصة) بتقرا من هنا — مصدر واحد للحقيقة.
function vatOn() {
  try {
    const s = require('./db').getSettings() || {};
    const v = s.vat_registered;
    return v === true || v === 'true' || v === 1 || v === '1';
  } catch (e) { return false; }
}
module.exports = { vatOn };
