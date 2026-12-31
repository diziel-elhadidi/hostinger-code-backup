'use strict';
// ============================================================================
// numinput.js — قارئ أرقام آمن لكل مبلغ جاي من مستخدم (بند «الأرقام العربية»)
//
//   السبب: «٥٬٠٠٠» بأرقام عربية كان بيتقري **صفر** في أكتر من مكان، وبوابات فلوس بتعدّي
//   لأن الرقم مش اتقرا. ده مش عيب شاشة — ده عيب أمان مالي.
//
//   القاعدة: أي رقم جاي من `b.` / `req.body` / `input.` / باراميتر URL يعدّي من هنا.
//   بيحوّل: ٠-٩ · ۰-۹ → 0-9 · يشيل الفواصل (٬ , _ والمسافات) · يشيل ٫ → نقطة · يقبل «١٢٣٤٫٥٦».
//   بيرجّع null لأي قيمة مش رقم (مش صفر) — عشان «مش عارف» يبان ويتمنع، مش يتقرا صفر.
// ============================================================================
const AR_MAP = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

function normalize(v) {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v).trim();
  if (!s) return '';
  s = s.replace(/[٠-٩۰-۹]/g, (d) => AR_MAP[d] || d);
  s = s.replace(/[٬,\u066C_\s]/g, '');      // فواصل الآلاف
  s = s.replace(/[٫\u066B]/g, '.');          // الفاصلة العشرية العربية
  s = s.replace(/[−–—]/g, '-');              // شرطات سالبة
  return s;
}

// رقم عام: null لو مش رقم
function toNum(v) {
  const s = normalize(v);
  if (s === '' || s === '-' || s === '.') return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// مبلغ: نفس الشيء + حدود + تقريب لقرشين
function toMoney(v, opts) {
  opts = opts || {};
  const n = toNum(v);
  if (n == null) return null;
  if (opts.min != null && n < opts.min) return null;
  if (opts.max != null && n > opts.max) return null;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// للاستخدام في الاختبارات والمسح: هل النص فيه أرقام عربية؟
const hasArabicDigits = (v) => /[٠-٩۰-۹]/.test(String(v == null ? '' : v));

module.exports = { normalize, toNum, toMoney, hasArabicDigits };
