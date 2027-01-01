'use strict';
// trucktype.js — نوع الشاحنة على العرض لازم يكون نوع معروف (قرار main ٢٢ ديسمبر ٢٠٢٦)
// قبل: الحقل t:'text' في meta، فتحقق القوايم العام (اللي بيمشي على select) ماكانش بيشتغل عليه —
// أي نص بيعدي، ونوع مش معروف بيرجّع capacityTon = null فالتسعير يرفض بعدين برسالة مش واضحة.
// القرار: `trailer` («تريلا» بنوع جسم مش مسجّل) **قيمة صحيحة** — لأن الحمل محسوب صح (٣٠ طن)
// والمعامل مش موجود، ورفضها بيمنع تعديل ١٦٠ عرض بلا مقابل. وأي نص تاني = رفض برسالة تسمّي القيم.
const TC = require('./typecode');

// TRUCK-TYPE-ONE-LIST (قرار محمد ١ يناير ٢٠٢٧ — رسالة 334071084 عبر main):
//   القايمة المعلنة للعميل = القايمة المسعّرة في الإعدادات (pricing.factors → معامل truck) — مصدر واحد.
//   «تريلا» عيلة مش نوع، و«فرداني»/«ديل» مرفوضين — فمابيظهروش في أي قايمة اختيار.
//   ملاحظة: check() لسه بيقبل أي كود معروف عشان العروض القديمة تفضل قابلة للتعديل (مفيش كسر بيانات).
function pricedLabels() {
  try {
    const cfg = require('./pricing').get();
    const f = (cfg.factors || []).find((x) => x.id === 'truck');
    return ((f && f.options) || []).map((o) => String((o && o.label) || '').trim()).filter(Boolean);
  } catch (e) { return []; }
}
function allowedCodes() {
  const labels = pricedLabels();
  if (!labels.length) return Object.keys(TC.LABELS);
  const codes = labels.map((l) => TC.codeOf(l)).filter(Boolean);
  return codes.length ? [...new Set(codes)] : Object.keys(TC.LABELS);
}
function allowedLabels() { const labels = pricedLabels(); return labels.length ? labels.slice() : allowedCodes().map((c) => TC.LABELS[c]); }

// بيرجّع { ok, why, code, canonical, message } — فاضي مسموح (مش محدد)
function check(value, opts) {
  const v = String(value == null ? '' : value).trim();
  const out = { ok: true, why: null, value: v, code: null, canonical: null, message: null };
  if (!v) { out.why = 'EMPTY'; return out; }
  const code = TC.codeOf(v);
  if (code) {
    // TRUCK-TYPE-STRICT-ON-CREATE (قرار محمد ١ يناير ٢٠٢٧ عبر main): الإنشاء يرفض أي نوع بره السبعة المسعّرة.
    //   التعديل بيتسامح لو النوع المخزّن هو نفسه (grandfathered) — العروض الـ١٦٠ القديمة تفضل قابلة للتعديل.
    const allowed = allowedCodes();
    const _prev = opts && opts.previous != null ? String(opts.previous).trim() : null;
    const _grandfathered = _prev != null && _prev === v;
    if (allowed.indexOf(code) < 0 && !_grandfathered) {
      out.ok = false; out.why = 'NOT_PRICED';
      out.message = 'نوع الشاحنة «' + v + '» مش من الأنواع المسعّرة. الأنواع المسموحة: ' + allowedLabels().join(' · ');
      return out;
    }
    out.code = code; out.canonical = TC.LABELS[code]; return out;
  }
  out.ok = false; out.why = 'NOT_A_TYPE';
  out.message = 'نوع الشاحنة «' + v + '» مش نوع معروف. الأنواع المسموحة: ' + allowedLabels().join(' · ') +
    '. لو الجسم مش محدد، اكتب «تريلا» — بتتسجل كـtrailer بحمل ٣٠ طن.';
  return out;
}

function assert(value, opts) {
  const r = check(value, opts);
  if (r.ok) return r;
  const e = new Error(r.message);
  e.status = 400; e.code = 'TRUCK_TYPE_INVALID'; e.check = r;
  throw e;
}

module.exports = { check, assert, allowedCodes, allowedLabels };
