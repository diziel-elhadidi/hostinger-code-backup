'use strict';
// ============================================================================
// vatguard.js — مصدر واحد لسويتش الضريبة + حارس «مفيش ضريبة مخفية».
//
// قرار محمد ٢٢ ديسمبر ٢٠٢٦ (عبر main) + توسيعه ٢٥ ديسمبر ٢٠٢٦:
//   «طيب مانقدر نفتحه ونلغيه على أي طلب» — السويتش على البوليصة/الطلب نفسه،
//   والإعداد العام settings.vat_registered بيحدد الافتراضي بس (مقفول = مفيش ١٤٪ تتحسب لوحدها).
//   القاعدة اللي مش قابلة للتفاوض: يا سطر الضريبة والمبلغ مع بعض، يا مفيش الاتنين.
//
// البنود اللي بيخدمها: VAT-PER-BOL-QUESTION · VAT-NO-HIDDEN-ANYWHERE.
// ثلاث مسارات بتقرا من هنا: البوليصة (bol.js) · الفاتورة (invoices.js) · الدفتر (journal.js).
// ============================================================================

const TOL = 0.01;
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

function settingsOf() { try { return require('./db').getSettings() || {}; } catch (e) { return {}; } }

// قراءة قيمة الإعداد العام: غايب أو أي حاجة غير true/1/نعم/yes ⇒ مقفول.
function parseSwitch(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  return t === 'true' || t === '1' || t === 'نعم' || t === 'yes';
}

// السويتش العام (الافتراضي بس). بيقرا الصف من settings مباشرة — مش من كاش الإعدادات —
// عشان أي كتابة على settings (من الإعدادات أو من سكربت) تبان فورًا ومفيش قيمة قديمة معلّقة.
// 2026-12-26 (قرار محمد عبر Main — بوابة تفعيل الضريبة): المفتاح لوحده مش دليل.
// التفعيل المعتبر هو اللي عدّى من vatgate.activate وساب سجل تسجيل كامل (تاريخ + رقم ضريبي مسجل + مين + نص التأكيد).
// أي كتابة مباشرة على vat_registered من برّه البوابة (سكربت/API/قاعدة) بتتعامل كأنها «مش مفعّل»،
// والمحاولة تتسجل في التدقيق مرة كل دقيقة بدل ما تعدّي بصمت.
function _trustedOn() {
  try { const VG = require('./vatgate'); if (VG && typeof VG.trustedOn === 'function') return !!VG.trustedOn(); } catch (e) { /* البوابة مش متحمّلة = مقفول */ }
  return false;
}
function vatOn(s) {
  if (s && typeof s === 'object' && 'vat_registered' in s) { if (!parseSwitch(s.vat_registered)) return false; return _trustedOn(); }
  try {
    const r = require('./db').db.prepare("SELECT v FROM settings WHERE k='vat_registered'").get();
    if (!r || r.v == null) return false;
    let v = r.v; try { v = JSON.parse(v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'vatguard.js:40' });}
    if (!parseSwitch(v)) return false;
    return _trustedOn();
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'vatguard.js:43' }); return false; }
}

// اختيار الضريبة على البوليصة نفسها: 'yes' | 'no' | 'unset'.
function bolChoice(op) {
  const v = String((op && op.c_vat) == null ? '' : op.c_vat).trim();
  if (v === 'نعم') return 'yes';
  if (v === 'لا') return 'no';
  return 'unset';
}

// هل الضريبة بتتحسب فعلًا على مستند مربوط ببوليصة؟
// سويتش البوليصة هو الحاكم (قرار محمد ٢٥ ديسمبر)؛ ولو البوليصة لسه مختارتش، الافتراضي العام.
function vatApplies(op, s) {
  const ch = bolChoice(op);
  if (ch === 'yes') return true;
  if (ch === 'no') return false;
  return vatOn(s);
}

// فحص إجمالي: الأساس + الضريبة (لو مفتوحة) = الإجمالي. أي انحراف = ضريبة مخفية.
function checkTotal(x) {
  const o = x || {};
  const out = [];
  const where = o.where || 'مستند';
  const base = o.base == null || o.base === '' ? null : Number(o.base);
  const vat = o.vat == null || o.vat === '' ? 0 : Number(o.vat);
  const total = o.total == null || o.total === '' ? null : Number(o.total);
  const on = o.on === undefined ? vatOn() : !!o.on;
  if (base == null || total == null) return { ok: true, expected: null, violations: out };
  const expected = r2(base + (on ? vat : 0));
  if (Math.abs(expected - r2(total)) > TOL) {
    out.push({ code: 'VAT_HIDDEN', where, msg: 'الإجمالي ' + r2(total) + ' مش مطابق ' + (on ? 'الأساس + الضريبة' : 'الأساس لوحده (الضريبة مقفولة)') + ' = ' + expected });
  }
  if (!on && Math.abs(vat) > TOL) {
    out.push({ code: 'VAT_OFF_BUT_CHARGED', where, msg: 'ضريبة ' + r2(vat) + ' محسوبة والبوليصة/السويتش مقفول' });
  }
  return { ok: !out.length, expected, violations: out };
}

function assertTotal(x) {
  const r = checkTotal(x);
  if (!r.ok) {
    const e = new Error('ضريبة مخفية في ' + ((x && x.where) || 'مستند') + ': ' + r.violations.map((v) => v.msg).join(' · '));
    e.code = 'VAT_HIDDEN'; e.violations = r.violations; e.status = 409;
    throw e;
  }
  return r;
}

// فحص قيد دفتر: لازم يتوازن، وحساب الضريبة ما يكونش مدين.
function checkEntry(entry, opts) {
  const o = opts || {};
  const vatGroup = o.vatGroup || 'ضريبة القيمة المضافة';
  const lines = (entry && entry.lines) || [];
  const out = [];
  let d = 0, c = 0;
  for (const l of lines) { d += Number(l.debit) || 0; c += Number(l.credit) || 0; }
  d = r2(d); c = r2(c);
  if (Math.abs(d - c) > TOL) out.push({ code: 'ENTRY_UNBALANCED', msg: 'قيد مش متوازن: مدين ' + d + ' · دائن ' + c });
  const vatNet = r2(lines.filter((l) => String(l.group || '') === vatGroup).reduce((a, l) => a + (Number(l.credit) || 0) - (Number(l.debit) || 0), 0));
  if (vatNet < -TOL) out.push({ code: 'VAT_DEBIT', msg: 'حساب الضريبة مدين ' + r2(-vatNet) + ' في قيد بوليصة' });
  return { ok: !out.length, debit: d, credit: c, vat_net: vatNet, violations: out };
}

module.exports = { TOL, vatOn, parseSwitch, bolChoice, vatApplies, checkTotal, assertTotal, checkEntry };
