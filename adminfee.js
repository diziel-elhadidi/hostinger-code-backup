'use strict';
// adminfee.js — الإداري مصدر واحد للفاتورة والمستحق (بند: cinv = الفاتورة)
// قرار محمد ٢٥ ديسمبر (أمر-٢٧٦): وعاء الإداري = سعر العميل + قسط التأمين.
// لو clientprice حسب الإداري (cp_admin) بنستخدمه زي ما هو؛ لو النقلة من غير سعر مورد
// (مسار c_rate) بنحسبه هنا بنفس النسبة — عشان الفاتورة والمستحق ما يفترقوش أبدًا.
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function rateFor(opCode) {
  try {
    const rv = require('./tripsplit').resolve(opCode);
    if (rv && rv.source === 'trip' && rv.pct && rv.pct.admin_fee_pct != null) {
      const v = +rv.pct.admin_fee_pct;
      if (Number.isFinite(v) && v >= 0) return v;
    }
  } catch (e) {
    // ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: مفيش مسارين): التدقيق انتقل هنا من invoices.js — البيت الواحد بيسجل وقوعه.
    //   التدقيق مش قاعدة بديلة: بيسجل إن حاجة وقعت، مش بيحسب بدالها.
    try { require('./db').audit('system', 'invoice_admin_rate_failed', opCode, { err: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { }
  }
  return +(require('./pricelayer').adminPct() || 0);
}
function baseOf(op) {
  const o = op || {};
  let prem = 0;
  try { prem = +(require('./pricelayer').premiumOf(o) || 0); } catch (e) { prem = 0; }
  return r2((+o.client_price || 0) + prem);
}
function feeOf(op) {
  const o = op || {};
  if (o.cp_admin != null && o.cp_admin !== '') return r2(o.cp_admin);
  const pct = rateFor(o.code);
  return pct > 0 ? r2(baseOf(o) * pct) : 0;
}
module.exports = { rateFor, baseOf, feeOf };
