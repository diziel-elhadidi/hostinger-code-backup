'use strict';
// paymethod.js — وسيلة السداد لازم تكون من القايمة (سيناريو ٦ من «نقلات الإثبات»، قرار محمد ٢٢ ديسمبر ٢٠٢٦)
// القياس على integ: طلب اتقبل ٢٠٠ بـpay_method='شيك مؤجل ٩٠ يوم' والقايمة فيها ٥ قيم بس — أي نص كان بيتقبل.
// السبب: الحقل في meta معرّف text مش select، فتحقق القوايم العام في server.js:474 ماكانش بيشتغل عليه.
// القايمة من الإعدادات (lists.pay_methods) — نفس مصدر الشاشة، مش نسخة مكتوبة في الكود.
// meta وdb بيتحملوا وقت الاستخدام — عشان الموديول يفضل قابل للاختبار من غير قاعدة

// PAY-METHOD-UNVALIDATED (2026-12-25): القايمة = pay_methods ∪ payment_methods.
// الشاشات بتستخدم الاتنين (pay_methods على الطلب، payment_methods على المصروف/العهدة/الدفتر)،
// فلو اتفحصنا على واحدة بس كنّا هنرفض قيمة صحيحة من الشاشة التانية. المصدر لسه الإعدادات.
function list() {
  let l = null;
  try { l = (require('./db').getSettings() || {}).lists; } catch (e) { l = null; }
  const def = (() => { try { return require('./meta').DEFAULT_LISTS || {}; } catch (e) { return {}; } })();
  const pick = (k) => (l && Array.isArray(l[k]) && l[k].length ? l[k] : (def[k] || []));
  const all = [...pick('pay_methods'), ...pick('payment_methods')];
  const out = [];
  for (const x of all) { const v = String(x == null ? '' : x).trim(); if (v && out.indexOf(v) < 0) out.push(v); }
  return out;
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
