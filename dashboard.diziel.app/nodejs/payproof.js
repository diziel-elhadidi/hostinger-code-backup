'use strict';
// PH-08-F01: كل عملية دفع لازم يكون معاها واحد من تلاتة: رقم مرجع، أو إيصال/مستند مرفوع، أو تحقق من المحاسب (بعلامة مميزة تفضل مسجلة).
const D = require('./db'); const K = require('./compute');
const PAY_LEDGER = ['تحصيل من عميل', 'سداد لمورد'];
const needs = (entity, row) => entity === 'expenses' ? true : PAY_LEDGER.includes(row.type);
// يرجّع { patch } لو في إثبات، أو { missing:true } لو لازم تحقق المحاسب. verified: المحاسب أكّد صراحةً
function proofOf(entity, row, verified, u) {
  if (!needs(entity, row)) return { patch: {} };
  if (String(row.ref_no || '').trim()) return { patch: { pay_proof: 'مرجع' } };
  if (D.db.prepare("SELECT 1 FROM attachments WHERE entity=? AND ref_code=? AND kind='إيصال / فاتورة' LIMIT 1").get(entity, row.code)) return { patch: { pay_proof: 'إيصال' } };
  if (verified === true) return { patch: { pay_proof: 'تحقق محاسب', pay_by: u.name || u.username, pay_at: K.todayISO() }, verifiedBy: true };
  return { missing: true };
}
const MSG = 'العملية دي من غير رقم مرجع ولا إيصال مرفوع. اكتب المرجع، أو ارفع الإيصال، أو أكّد إنك تحققت من الدفع بنفسك (هيتسجل بعلامة "تحقق محاسب").';
module.exports = { proofOf, MSG, PAY_LEDGER };
