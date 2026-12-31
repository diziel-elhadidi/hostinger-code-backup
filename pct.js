'use strict';
// ============================================================================
// pct.js — النسب في النظام: كسر في التخزين · نسبة في العرض · تحويل صريح في الإدخال (بند UI-098)
//
// قرار محمد/main ٢٥ ديسمبر ٢٠٢٦: «كسر في التخزين، نسبة في العرض، تحويل صريح في الإدخال —
// ومفيش رقم بيتكتب في الكود غير في الدالة دي».
//
// المشكلة اللي بيقفلها: الضريبة والخصم بيتخزنوا 0.14 (= ١٤٪) والعمولة والمصاريف الإدارية
// بتتعرض بنسبة %، فالمستخدم بيكتب 14 مكان 0.14 والشاشة تقبلها بصمت.
//
// الاستخدام:
//   pctText(0.14)                 → '14٪'        (للعرض في أي شاشة)
//   pctText(0.035, 1)             → '3.5٪'
//   parsePctInput('14')           → { ok:true, value:0.14, note:'14٪ = 0.14' }   (إدخال في خانة كسر)
//   parsePctInput('0.14')         → { ok:true, value:0.14 }
//   parsePctInput('14%')          → { ok:true, value:0.14, note:'14٪ = 0.14' }
//   parsePctInput('140')          → { ok:false, code:'PCT_TOO_BIG' }             (مفيش قبول صامت)
// ============================================================================
const PCT = '٪';      // العلامة العربية
const PCT_EN = '%';   // العلامة اللاتينية
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function round(x, d) { const p = Math.pow(10, d == null ? 4 : d); return Math.round(Number(x) * p) / p; }
function arDigits(str) { return String(str).replace(/[0-9]/g, (d) => AR_DIGITS[+d]); }

// عرض: من الكسر للنسبة. null/'' → '—'
//   lang: 'ar-latin' (الافتراضي — واجهات النظام: أرقام لاتينية وعلامة ٪ عربية)
//         'ar'        (الورق العربي: أرقام عربية وعلامة ٪)
//         'en'        (الإنجليزية: أرقام لاتينية وعلامة %)
// السبب: الورقة العربية ما ينفعش يكون فيها سطر «١٢٪» وسطر «14٪» في نفس الصفحة.
function pctText(fraction, digits, lang) {
  if (fraction == null || fraction === '') return '—';
  const n = Number(fraction);
  if (!Number.isFinite(n)) return '—';
  const d = digits == null ? 2 : digits;
  const v = round(n * 100, d);
  const num = String(d === 0 ? Math.round(v) : v);
  const L = String(lang || 'ar-latin').toLowerCase();
  if (L === 'en') return num + PCT_EN;
  if (L === 'ar') return arDigits(num) + PCT;
  return num + PCT;
}

// إدخال: المستخدم بيكتب نسبة مئوية (14 أو 14% أو 3.5) والتخزين كسر (0.14).
// أي قيمة أكبر من ١٠٠٪ مرفوضة — مفيش قبول صامت لرقم غلط.
function parsePctInput(raw) {
  const s = String(raw == null ? '' : raw).trim().replace(/%/g, '').replace(/٪/g, '').replace(/,/g, '.');
  if (!s) return { ok: true, value: null, note: null };
  const n = Number(s);
  if (!Number.isFinite(n)) return { ok: false, code: 'PCT_NOT_NUMBER', error: 'اكتب نسبة مئوية بالأرقام (مثال: 14 أو 3.5).' };
  if (n < 0) return { ok: false, code: 'PCT_NEGATIVE', error: 'النسبة ما تكونش سالبة.' };
  if (n > 100) return { ok: false, code: 'PCT_TOO_BIG', error: 'أعلى نسبة 100٪. لو تقصد كسر (0.14) اكتب 14.' };
  const value = round(n / 100, 6);
  // لو المستخدم كتب شكل الكسر بالغلط (0.14 وهو يقصد 14٪) — الحالة دي مش قابلة للتمييز آليًا،
  // فبنعرض النص دايمًا: «14٪ = 0.14» عشان يبان اللي هيتخزن قبل الحفظ.
  return { ok: true, value, note: (Number.isInteger(n) ? String(n) : String(n)) + PCT + ' = ' + value };
}

// PCT-ONE-UNIT (٣١ ديسمبر ٢٠٢٦): التحويل بين الكسر والنسبة في مكان واحد.
//   القاعدة: التخزين والحساب **كسر** (0.03 = ٣٪). اللي بيتخزن نسبة (sales_commission_pct · referral_pct
//   وshare_pct) بيتحول من هنا — مفيش /100 أو *100 في أي حساب فلوس تاني.
const fracFromPct = (p) => { const n = Number(p); return Number.isFinite(n) ? round(n / 100, 6) : 0; };
const pctFromFrac = (f) => { const n = Number(f); return Number.isFinite(n) ? round(n * 100, 6) : 0; };

module.exports = { pctText, parsePctInput, arDigits, PCT, PCT_EN, fracFromPct, pctFromFrac };
