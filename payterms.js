'use strict';
// payterms.js — ميعاد الدفع: كود مخزّن + تسمية معروضة (قاعدة محمد ١٨ ديسمبر: «الترجمة ممنوع تغيّر قيمة مخزّنة»)
// القايمة في الإعدادات عربي («فوري · بعد التفريغ · آجل بعدد أيام») واللي متخزّن على برود أكواد
// (credit30 ×١٣٠ · on_delivery ×٣٨ · فاضي ×١٠). الموديول ده مصدر واحد للطرفين:
// codeOf() بياخد أي صيغة (كود · عربي · قديم) ويرجّع الكود القانوني، و labelOf() بيرجّع العربي.
const CODES = ['immediate', 'advance', 'on_delivery', 'credit'];
const LABELS = { immediate: 'فوري', advance: 'مقدم', on_delivery: 'بعد التفريغ', credit: 'آجل بعدد أيام' };
const ALIASES = {
  immediate: 'immediate', 'فوري': 'immediate', فورى: 'immediate',
  advance: 'advance', 'مقدم': 'advance',
  on_delivery: 'on_delivery', 'بعد التفريغ': 'on_delivery', 'عند التفريغ': 'on_delivery', delivery: 'on_delivery',
  credit: 'credit', 'آجل بعدد أيام': 'credit', 'آجل': 'credit', 'اجل': 'credit', 'credit30': 'credit', credit60: 'credit', credit90: 'credit',
};
const norm = (s) => String(s == null ? '' : s).trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ').toLowerCase();

// بيرجّع الكود القانوني أو null لو مش معروف (مفيش تخمين)
function codeOf(value) {
  const v = norm(value);
  if (!v) return null;
  for (const k of Object.keys(ALIASES)) if (norm(k) === v) return ALIASES[k];
  // credit + رقم أيام (credit30 · credit 45)
  const m = v.match(/^credit\s*(\d{1,3})?$/);
  if (m) return 'credit';
  // «آجل 30 يوم» / «آجل 30» / «اجل ٤٥ يوم» — الحقل حر النص في meta (pay_terms: text)
  // واللي متخزّن على برود صيغ مختلفة. من غير السطر ده، «آجل 30 يوم» بيرجع null
  // فبوابة التسليم تفتكره «مش آجل» وتقفل شركة ليها آجل. (الرقم أيام مش شرط.)
  const mc = v.match(/^ا?جل\s*[0-9\u0660-\u0669]{0,3}\s*(يوم|يومان|شهر|شهور)?$/);
  if (mc) return 'credit';
  return null;
}
function labelOf(value) { const c = codeOf(value); return c ? LABELS[c] : null; }
// آجل = معلومة مش منع. البوابة بتقرا من الخريطة — مش من بادئة نص.
function isCredit(value) { return codeOf(value) === 'credit'; }
function isKnown(value) { return codeOf(value) !== null; }

module.exports = { CODES, LABELS, ALIASES, codeOf, labelOf, isCredit, isKnown };
