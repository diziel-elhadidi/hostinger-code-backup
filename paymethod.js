'use strict';
// paymethod.js — وسيلة السداد لازم تكون من القايمة (سيناريو ٦ من «نقلات الإثبات»، قرار محمد ٢٢ ديسمبر ٢٠٢٦)
// القياس على integ: طلب اتقبل ٢٠٠ بـpay_method='شيك مؤجل ٩٠ يوم' والقايمة فيها ٥ قيم بس — أي نص كان بيتقبل.
// السبب: الحقل في meta معرّف text مش select، فتحقق القوايم العام في server.js:474 ماكانش بيشتغل عليه.
// القايمة من الإعدادات (lists.pay_methods) — نفس مصدر الشاشة، مش نسخة مكتوبة في الكود.
// meta وdb بيتحملوا وقت الاستخدام — عشان الموديول يفضل قابل للاختبار من غير قاعدة

function list() {
  let l = null;
  try { l = (require('./db').getSettings() || {}).lists; } catch (e) { l = null; }
  const arr = (l && Array.isArray(l.pay_methods) && l.pay_methods.length) ? l.pay_methods : ((require('./meta').DEFAULT_LISTS || {}).pay_methods || []);
  return arr.map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
}

// بيرجّع { ok, why, value, allowed, message } — فاضي مسموح (مش محدد، مش قيمة غلط)
function check(value) {
  const allowed = list();
  const v = String(value == null ? '' : value).trim();
  const out = { ok: true, why: null, value: v, allowed: allowed, message: null };
  if (!v) { out.why = 'EMPTY'; return out; }
  if (allowed.indexOf(v) >= 0) return out;
  out.ok = false; out.why = 'NOT_IN_LIST';
  out.message = 'وسيلة السداد «' + v + '» مش من القايمة. القيم المسموحة: ' + allowed.join(' · ') +
    '. لو محتاج قيمة جديدة، ضيفها من #/settings ← قايمة «وسائل السداد» — مش بكتابتها في الطلب.';
  return out;
}

function assert(value) {
  const r = check(value);
  if (r.ok) return r;
  const e = new Error(r.message);
  e.status = 400; e.code = 'PAY_METHOD_INVALID'; e.check = r;
  throw e;
}

module.exports = { check, assert, list };
