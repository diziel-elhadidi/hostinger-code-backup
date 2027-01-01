'use strict';
// ============================================================================
// cclass.js — تصنيف العميل: قيمة غلط تترفض، فاضي يعدّي (قرار main ١ يناير ٢٠٢٧)
//
// السبب: `compute.js:452` بيعمل `o.c_class || classOf(cl)`، و`classOf` بيرجّع «شركة»
// لأي طرف مالوش `tax_class`. يعني أي قيمة بره القايمة (مثال «مؤسسة») كانت بتتعامل
// كـ«شركة» بالحرف: الضريبة إجبارية والعمولة جوّه النولون — من غير أي رسالة. فلوس بتتغيّر
// في صمت. (بند `C-CLASS-UNKNOWN-CHANGES-MONEY`)
//
// الأرقام المقيسة على برود (main، ١ يناير ٢٠٢٧):
//   parties.tax_class:    (فاضي) ٢٧ · شركة ١٠ · فرد ٦        [٤٣]
//   operations.c_class:   (فاضي) ١
//   اللي بره الأربعة:     صفر قيمة غريبة
// ⇒ الرفض على «قيمة غلط» بس. **الفاضي مسموح وممنوع يترفض**: الـ٢٧ دول ٦٣٪ من الأطراف،
//   ورفضهم بيقفل نص القاعدة. والفاضي مش «غلط» — هو «مش متصنّف»، والكود بيعامله «شركة»
//   زي ما هو من الأول (سلوك متعمّد، مش هيتبدّل هنا).
//
// القايمة المعتمدة = `meta.DEFAULT_LISTS.tax_classes` (٤ فئات). مصدر واحد — مش قايمة
// تانية مكتوبة هنا. ممنوع توسيعها أو تضييقها من غير قرار.
// ============================================================================

const FALLBACK = ['شركة', 'فرد', 'مقاول', 'مكتب'];   // لو meta مش مقروء

function classes() {
  try {
    const l = require('./meta').DEFAULT_LISTS.tax_classes;
    if (Array.isArray(l) && l.length) return l.slice();
  } catch (e) { /* meta مش مقروء ⇒ القايمة المحفوظة */ }
  return FALLBACK.slice();
}

function norm(v) {
  return String(v == null ? '' : v)
    .replace(/[\u064B-\u0652\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ').trim();
}

function isBlank(v) { return v == null || String(v).trim() === ''; }

// { ok, blank?, value?, code?, status?, message? }
function check(v) {
  if (isBlank(v)) return { ok: true, blank: true, value: null };
  const raw = String(v).trim();
  const n = norm(raw);
  const hit = classes().find((c) => norm(c) === n);
  if (hit) return { ok: true, blank: false, value: hit };
  return {
    ok: false, blank: false, value: raw, code: 'C_CLASS_UNKNOWN', status: 400,
    message: 'تصنيف العميل «' + raw.slice(0, 40) + '» مش معروف — المتاح: ' + classes().join(' · ') + '.',
  };
}

// بوابة ترمي 400 — بنمرّر `bad` زي باقي الحُرّاس عشان نفس شكل الخطأ.
function assertKnown(v, bad) {
  const r = check(v);
  if (r.ok) return r;
  if (typeof bad === 'function') throw bad(r.message);
  const e = new Error(r.message); e.status = 400; e.code = r.code;
  throw e;
}

module.exports = { FALLBACK, classes, norm, isBlank, check, assertKnown };
