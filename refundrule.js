'use strict';
// refundrule.js — ٢٨ ديسمبر ٢٠٢٦ (UJ-DEP-30): قاعدة الاسترداد عند إلغاء النقلة.
//   بتقرا **المسجل على النقلة** بس (cancel_fee · cancel_fee_state · المدفوع) ومابتخترعش نسبة.
//   - cancel_fee_state = 'لا رسوم' أو cancel_fee = 0  ⇒ استرداد كامل
//   - 0 < cancel_fee < المدفوع                        ⇒ استرداد الرصيد (المدفوع − الرسوم)
//   - cancel_fee >= المدفوع                            ⇒ مفيش استرداد
//   الدالة **قراءة/حساب بس** — مش موصولة بأي مسار صرف لحد ما محمد يعتمد السياسة.
const D = require('./db');
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
function paidOf(opCode) {
  const c = String(opCode || '');
  if (!c) return 0;
  let paid = 0;
  try { paid += Number(D.db.prepare("SELECT COALESCE(SUM(amount),0) a FROM deposit_receipts WHERE op_code=? AND COALESCE(void,'')<>'نعم'").get(c).a) || 0; } catch (e) { }
  try { paid += Number(D.db.prepare("SELECT COALESCE(SUM(amount),0) a FROM invoice_payments WHERE op_code=? AND voided_at IS NULL").get(c).a) || 0; } catch (e) { }
  return r2(paid);
}
function ruleOf(opCodeOrRow) {
  const row = (opCodeOrRow && typeof opCodeOrRow === 'object') ? opCodeOrRow : (D.getRow('operations', String(opCodeOrRow || '')) || {});
  const fee = r2(row.cancel_fee);
  const state = String(row.cancel_fee_state || '').trim();
  const paid = (opCodeOrRow && typeof opCodeOrRow === 'object' && opCodeOrRow._paid != null) ? r2(opCodeOrRow._paid) : paidOf(row.code);
  let mode = 'full', refund = paid;
  if (fee <= 0.005) { mode = 'full'; refund = paid; }
  else if (fee < paid - 0.005) { mode = 'balance'; refund = r2(paid - fee); }
  else { mode = 'none'; refund = 0; }
  return { ok: true, operation: row.code || null, paid, cancel_fee: fee, cancel_fee_state: state || null, mode, refund, fee_kept: r2(paid - refund) };
}
module.exports = { ruleOf, paidOf };
