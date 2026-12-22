'use strict';
// trucktype.js — نوع الشاحنة على العرض لازم يكون نوع معروف (قرار main ٢٢ ديسمبر ٢٠٢٦)
// قبل: الحقل t:'text' في meta، فتحقق القوايم العام (اللي بيمشي على select) ماكانش بيشتغل عليه —
// أي نص بيعدي، ونوع مش معروف بيرجّع capacityTon = null فالتسعير يرفض بعدين برسالة مش واضحة.
// القرار: `trailer` («تريلا» بنوع جسم مش مسجّل) **قيمة صحيحة** — لأن الحمل محسوب صح (٣٠ طن)
// والمعامل مش موجود، ورفضها بيمنع تعديل ١٦٠ عرض بلا مقابل. وأي نص تاني = رفض برسالة تسمّي القيم.
const TC = require('./typecode');

function allowedCodes() { return Object.keys(TC.LABELS); }
function allowedLabels() { return allowedCodes().map((c) => TC.LABELS[c]); }

// بيرجّع { ok, why, code, canonical, message } — فاضي مسموح (مش محدد)
function check(value) {
  const v = String(value == null ? '' : value).trim();
  const out = { ok: true, why: null, value: v, code: null, canonical: null, message: null };
  if (!v) { out.why = 'EMPTY'; return out; }
  const code = TC.codeOf(v);
  if (code) { out.code = code; out.canonical = TC.LABELS[code]; return out; }
  out.ok = false; out.why = 'NOT_A_TYPE';
  out.message = 'نوع الشاحنة «' + v + '» مش نوع معروف. الأنواع المسموحة: ' + allowedLabels().join(' · ') +
    '. لو الجسم مش محدد، اكتب «تريلا» — بتتسجل كـtrailer بحمل ٣٠ طن.';
  return out;
}

function assert(value) {
  const r = check(value);
  if (r.ok) return r;
  const e = new Error(r.message);
  e.status = 400; e.code = 'TRUCK_TYPE_INVALID'; e.check = r;
  throw e;
}

module.exports = { check, assert, allowedCodes, allowedLabels };
