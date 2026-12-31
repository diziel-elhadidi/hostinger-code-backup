'use strict';
// duedate.js — حساب ميعاد استحقاق التحصيل في مكان واحد.
// القاعدة (قرار Main 2026-12-10، وكانت جوه dueswatch.js): الميعاد = «ميعاد الصرف» المكتوب على الطلب،
// وإلا تاريخ التسليم + أيام السماح (أيام الطلب، وإلا أيام كارت العميل). مفيش الاثنين = مفيش ميعاد.
// اتطلع هنا عشان تذكير السداد (payremind.js) وقايمة التحصيل (dueswatch.js) يحسبوا بنفس المعادلة.
const day = (v) => { const s = v ? String(v).slice(0, 10) : ''; return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
const addDays = (iso, n) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + Number(n)); return t.toISOString().slice(0, 10); };
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const daysBetween = (a, b) => (day(a) && day(b)) ? Math.round((Date.parse(day(a) + 'T00:00:00Z') - Date.parse(day(b) + 'T00:00:00Z')) / 86400000) : null;

// o: صف فيه pay_due_date و delivery_date و credit_days (أيام الطلب) و party_credit_days (أيام العميل)
function dueOf(o) {
  o = o || {};
  const manual = day(o.pay_due_date);
  if (manual) return { due: manual, src: 'manual' };
  const dd = day(o.delivery_date);
  const cd = num(o.credit_days) || num(o.party_credit_days);
  if (dd && cd > 0) return { due: addDays(dd, cd), src: 'auto' };
  return { due: null, src: 'none' };
}
module.exports = { day, addDays, num, daysBetween, dueOf };
