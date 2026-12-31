'use strict';
// ============================================================================
// vatliability.js — VAT-AS-LIABILITY (بند 3186، ٣١ ديسمبر ٢٠٢٦)
//
//   البند: «الضريبة داخلة في حسابات الرحلة — لازم تتشال وتتحسب كالتزام على الفاتورة لوحدها».
//
//   القاعدة الحاكمة: **الإجمالي اللي العميل بيدفعه مايتغيّرش ولا قرش.** اللي بيتغيّر هو التقسيم:
//     • حساب النقلة (اللي بيتبني في compute.cinv) بيبقى **صافي بدون ضريبة**
//     • الضريبة بتظهر **التزام** على الفاتورة لوحدها (invoices.vat_amount — موجود أصلًا)
//     • الإجمالي = صافي النقلة + الالتزام (نفس الرقم القديم بالحرف)
//
//   المفتاح `vat_as_liability`: '0' (افتراضي) = كل حاجة زي ما هي، صفر تغيير في أي رقم.
//   الموديول ده بيشتغل على الكائن في الذاكرة فقط — مابيكتبش في قاعدة البيانات ومابيعدّلش أي مبلغ.
// ============================================================================
// أرقام عربية/فارسية → لاتينية قبل أي حساب (نفس درس 2902: «٥٬٠٠٠» كانت بتتقرا صفر)
const AR = (s) => String(s).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const N = (v) => { const n = Number(AR(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const KEY = 'vat_as_liability';

function enabled() {
  try { const S = require('./db').getSettings() || {}; return String(S[KEY] == null ? '0' : S[KEY]).trim() === '1'; }
  catch (e) { return false; }
}

// تقسيم نقي: مدخلات = إجمالي العميل (cinv) والضريبة المحسوبة (c_vat_amt)
function split(total, vat) {
  const t = r2(total), v = Math.max(0, r2(vat));
  const net = r2(t - v);
  const vv = v > t ? t : v;   // حماية: ضريبة أكبر من الإجمالي = تلتهم الإجمالي، مش تطلع صافي سالب
  return {
    trip_net: vv > 0 ? r2(t - vv) : t,
    vat_liability: vv,
    total: t,
    unchanged: r2((vv > 0 ? r2(t - vv) : t) + vv) === t,
    clamped: v > t,
  };
}

// بيتنادى من compute بعد حساب cinv — **مابيغيّرش cinv**
function apply(o) {
  if (!o || typeof o !== 'object') return null;
  if (!enabled()) { o.vat_split = null; return null; }
  const total = N(o.cinv), vat = N(o.c_vat_amt);
  const s = split(total, vat);
  o.c_vat_liab = s.vat_liability;        // التزام على الفاتورة
  o.c_trip_net = s.trip_net;             // حساب النقلة صافي بدون ضريبة
  o.vat_split = s;
  return s;
}

// تقسيم **سطور كشف الحساب**: سطر «نقلة» بالإجمالي بيبقى سطرين —
//   (١) صافي النقلة   (٢) التزام ضريبة القيمة المضافة.
// المجموع مايتغيّرش. بيتخطّى: السطر المعلّق (pending) · أي نوع تاني (فاتورة إيجار/تأمين/إكرامية) ·
// أي سطر ضريبته أكبر من قيمته (حماية من صافي سالب).
function splitLines(lines, opts) {
  opts = opts || {};
  if (!opts.force && !enabled()) return lines;
  const vatOf = typeof opts.vatOf === 'function' ? opts.vatOf : () => 0;
  const out = [];
  for (const l of (lines || [])) {
    if (!l || l.type !== 'نقلة' || l.invoice == null || l.pending) { out.push(l); continue; }
    const vat = Math.max(0, r2(vatOf(l)));
    const inv = r2(l.invoice);
    if (!(vat > 0) || vat > inv) { out.push(l); continue; }
    out.push(Object.assign({}, l, { invoice: r2(inv - vat), vat_split: true }));
    out.push(Object.assign({}, l, {
      code: String(l.code) + '-VAT', type: 'ضريبة القيمة المضافة (التزام)',
      invoice: vat, rate: 0, qty: null, vat_of: l.code,
      notes: 'ضريبة القيمة المضافة — التزام على الفاتورة (مش دخل نقلة)',
    }));
  }
  return out;
}

module.exports = { enabled, split, apply, splitLines, KEY };
