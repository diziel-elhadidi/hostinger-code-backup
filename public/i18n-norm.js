'use strict';
/* i18n-norm.js — توحيد مفتاح الترجمة على الطرفين (٢٢ ديسمبر ٢٠٢٦).
 *
 * العيب اللي الملف ده بيصلحه: المحرك كان بيوحّد المسافات في نص العرض بس، بينما القاموس
 * مخزّن «،» والفاصل اللي بيوصل من الـDOM أو من تركيب نص بيبقى «,» — فالجملة الطويلة
 * عمرها ما كانت بتطابق مفتاحها. أي تطبيع على طرف واحد = نفس العيب.
 *
 * القاعدة: نفس الدالة على مفتاح القاموس وعلى نص البحث. مفيش تطبيع في مكان والتخزين في مكان تاني.
 * القواعد: تطويل · تشكيل · فاصلة عربية/لاتينية · فاصلة منقوطة · علامة استفهام · أقواس تنصيص · مسافات.
 */
(function (root, factory) {
  var fn = factory();
  if (typeof module === 'object' && module.exports) module.exports = fn;
  if (root) root.dzNorm = fn;
})(typeof window !== 'undefined' ? window : null, function () {
  return function dzNorm(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0640]/g, '')            // تطويل
      .replace(/[\u064B-\u0652]/g, '')     // تشكيل
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); }) // أرقام عربية → لاتينية
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); }) // أرقام فارسية
      .replace(/[،,]/g, ',')
      .replace(/[؛;]/g, ';')
      .replace(/[؟?]/g, '?')
      .replace(/[«»“”]/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  };
});
