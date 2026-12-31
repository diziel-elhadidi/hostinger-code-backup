'use strict';
// PH-08-F01: كل عملية دفع لازم يكون معاها واحد من تلاتة: رقم مرجع، أو إيصال/مستند مرفوع، أو تحقق من المحاسب (بعلامة مميزة تفضل مسجلة).
const D = require('./db'); const K = require('./compute');
const PAY_LEDGER = ['تحصيل من عميل', 'سداد لمورد'];
const needs = (entity, row) => entity === 'expenses' ? true : PAY_LEDGER.includes(row.type);
// م٣: مورد «فرد» — طريقة الدفع تحكم ما يُقفل الدفعة
const CASH = (m) => /كاش|نقدي/.test(String(m || ''));
const isFardSupplier = (row) => { try { const p = D.db.prepare('SELECT type,supplier_class FROM parties WHERE code=?').get(String(row.party || '')); return !!(p && p.type === 'مورد' && p.supplier_class === 'فرد'); } catch (e) { return false; } };   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
const MSG_CASH = 'دفعة مورد فرد كاش: صورة إيصال الاستلام إلزامية قبل قفل الدفعة (لا استثناء). ارفع الإيصال على القيد الأول.';
const MSG_REF = 'دفعة مورد فرد بتحويل/محفظة: رقم أو مرجع العملية إلزامي قبل قفل الدفعة.';
// يرجّع { patch } لو في إثبات، أو { missing:true } لو لازم تحقق المحاسب. verified: المحاسب أكّد صراحةً
const MSG_POD = 'النقلة دي مفيهاش إثبات تسليم (POD) مرفوع. تحصيل فلوس من العميل على نقلة من غير إثبات تسليم ممنوع — ارفع مستند «إثبات تسليم (POD)» على النقلة الأول.';
// 2026-12-17 (بند 452، قرار main): الإيراد مقفول على الدليل زيه زي المصروف — تحصيل من عميل على نقلة لازم يكون معاها POD
function hasPod(opCode) {
  if (!opCode) return false;
  try { return !!D.db.prepare("SELECT 1 FROM attachments WHERE entity='operations' AND ref_code=? AND kind=? LIMIT 1").get(String(opCode), K.POD_KIND); } catch (e) { return false; }
}
// POD-MISSING-TWO-SOURCES (٣٠/١٢/٢٠٢٦): نص توقيع المستلم على البوليصة — نص إثبات التسليم المكتمل مع صورة POD.
function receiverSig(opCode) {
  if (!opCode) return false;
  try {
    const r = D.db.prepare("SELECT COUNT(*) c FROM bol_signatures s JOIN bols b ON b.id=s.bol_id WHERE b.op_code=? AND s.role IN ('receiver','client','shipper')").get(String(opCode));
    return !!(r && +r.c > 0);
  } catch (e) { return false; }
}
function proofOf(entity, row, verified, u) {
  if (!needs(entity, row)) return { patch: {} };
  // COLLECTION-ALLOWED-WITHOUT-POD-BEFORE-CLOSE (٣١/١٢/٢٠٢٦): كان أي تحصيل بدون POD = دليل ناقص، وده كان
  //   بيمنع اعتماد التحصيل المسموح أصلًا قبل التسليم (سياسة محمد: الـPOD شرط للقفل النهائي بس). الحكم بقى
  //   نفس حكم السقف المستخدم في التسجيل والاعتماد: لحد المستحق على العميل مسموح، وفوق المستحق محتاج POD.
  if (entity === 'ledger' && String(row.type || '') === 'تحصيل من عميل' && String(row.operation || '').trim() && !hasPod(row.operation)) {
    let _ccp = { ok: true };
    try { _ccp = require('./paygate').collectCapCheck(row.operation, (row.net != null ? row.net : row.total), row.code); } catch (e) { _ccp = { ok: true }; }
    if (!_ccp.ok) return { missing: true, msg: MSG_POD, need_pod: true };
  }
  if (entity === 'ledger' && String(row.type || '') === 'سداد لمورد' && isFardSupplier(row)) {
    const hasReceipt = () => !!D.db.prepare("SELECT 1 FROM attachments WHERE entity=? AND ref_code=? AND kind='إيصال / فاتورة' LIMIT 1").get(entity, row.code);
    if (CASH(row.method)) return hasReceipt() ? { patch: { pay_proof: 'إيصال' } } : { missing: true, msg: MSG_CASH };
    return String(row.ref_no || '').trim() ? { patch: { pay_proof: 'مرجع' } } : { missing: true, msg: MSG_REF };
  }
  if (String(row.ref_no || '').trim()) return { patch: { pay_proof: 'مرجع' } };
  if (D.db.prepare("SELECT 1 FROM attachments WHERE entity=? AND ref_code=? AND kind='إيصال / فاتورة' LIMIT 1").get(entity, row.code)) return { patch: { pay_proof: 'إيصال' } };
  if (verified === true) return { patch: { pay_proof: 'تحقق محاسب', pay_by: u.name || u.username, pay_at: K.todayISO() }, verifiedBy: true };
  return { missing: true };
}
const MSG = 'العملية دي من غير رقم مرجع ولا إيصال مرفوع. اكتب المرجع، أو ارفع الإيصال، أو أكّد إنك تحققت من الدفع بنفسك (هيتسجل بعلامة "تحقق محاسب").';
module.exports = { receiverSig, proofOf, MSG, MSG_CASH, MSG_REF, MSG_POD, PAY_LEDGER, hasPod };
