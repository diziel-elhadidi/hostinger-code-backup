'use strict';
// تسعير النقلة تحت العقد بالاتفاق (2026-12-14 — قرار محمد): النقلة الجديدة بتاخد سعر البند المتفق عليه لحظة الإنشاء،
// مع ظهور priced_by، ويبقى السعر قابلًا للتعديل يدويًا (حينها priced_by = manual). ولا بند مطابق = السعر العادي.
const D = require('./db');
let ready = false;
function ensure() {
  if (ready) return;
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
    if (!cols.has('priced_by')) D.db.exec("ALTER TABLE operations ADD COLUMN priced_by TEXT");
    if (!cols.has('agreed_rate_id')) D.db.exec('ALTER TABLE operations ADD COLUMN agreed_rate_id INTEGER');
  } catch (e) { /* أول تشغيل */ }
  ready = true;
}
function applyOnCreate(code) {
  ensure();
  const o = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code));
  if (!o || !o.offer) return null;
  const f = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(o.offer));
  if (!f || !f.open_contract) { try { D.db.prepare("UPDATE operations SET priced_by='standard' WHERE code=? AND (priced_by IS NULL OR priced_by='')").run(code); } catch (e) {} return null; }
  const OC = require('./opencontracts');
  // 2026-12-15 (قرار محمد): العقد المقفل بإخطار أو الموقوف مبيتسعرش بالاتفاق — النقلة بترجع للسعر العادي بأثر واضح
  let ocRow = null;
  try { ocRow = D.db.prepare('SELECT code,status FROM open_contracts WHERE UPPER(code)=?').get(String(f.open_contract).toUpperCase()); } catch (e) { ocRow = null; }
  if (!ocRow || ocRow.status !== 'active') {
    try { D.db.prepare("UPDATE operations SET priced_by='standard' WHERE code=?").run(code); D.bump(); } catch (e) {}
    try { D.audit('system', 'oc_price_blocked', 'operations', code, { contract: f.open_contract, status: ocRow ? ocRow.status : 'missing' }); } catch (e) {}
    return { priced_by: 'standard', blocked: true, status: ocRow ? ocRow.status : 'missing' };
  }
  const rate = OC.rateFor(f.open_contract, { from: f.from_place, to: f.to_place, truck_type: f.truck_type, date: o.start_date || require('./dzday').today() });
  if (!rate) {
    try { D.db.prepare("UPDATE operations SET priced_by='standard' WHERE code=?").run(code); D.bump(); } catch (e) {}
    try { D.audit('system', 'oc_price_standard', 'operations', code, { contract: f.open_contract, why: 'no matching rate' }); } catch (e) {}
    return { priced_by: 'standard' };
  }
  // 2026-12-22: كان Number(rate.price) || 0 => سعر عقد ناقص بيتكتب صفر على النقلة
  // => تكلفة أقل من الحقيقة وربح وهمي. السعر الناقص = مفيش سعر صالح، مش صفر.
  const _p = Number(rate.price);
  if (!(_p > 0)) {
    try { D.db.prepare("UPDATE operations SET priced_by='standard' WHERE code=?").run(code); D.bump(); } catch (e) {}
    try { D.audit('system', 'oc_price_no_rate_price', 'operations', code, { contract: f.open_contract, unit: rate.unit || null, why: 'rate without price' }); } catch (e) {}
    return { priced_by: 'standard', why: 'rate_without_price' };
  }
  const price = _p;
  const lump = rate.unit === 'trip';
  // 2026-12-19 (مراجعة أمنية — بند ٢٥): سعر العقد المفتوح كان بيتكتب على النقلة من غير ما يتأكد إن الطلب
  //   بتاع نفس عميل العقد، ومن غير وحدة (calc) لو السعر مش مقطوع — يعني السعر يتفسر غلط.
  { let _ocClient = null; try { _ocClient = (D.db.prepare('SELECT client FROM open_contracts WHERE UPPER(code)=?').get(String(f.open_contract || '').toUpperCase()) || {}).client || null; } catch (e) { _ocClient = null; }
    if (_ocClient && String(_ocClient) !== String(f.client || '')) {
      try { D.db.prepare("UPDATE operations SET priced_by='standard' WHERE code=?").run(code); D.bump(); } catch (e) {}
      try { D.audit('system', 'oc_price_client_mismatch', 'operations', code, { contract: f.open_contract, contract_client: _ocClient, offer_client: f.client || null }); } catch (e) {}
      return { priced_by: 'standard', reason: 'client_mismatch' };
    } }
  const _unitCalc = lump ? 'بالنقلة (مبلغ مقطوع)' : (rate.unit === 'ton' ? 'بالوزن (طن)' : null);
  try {
    if (lump) D.db.prepare("UPDATE operations SET c_rate=?, calc=COALESCE(NULLIF(calc,''),?), priced_by='agreement', agreed_rate_id=? WHERE code=?").run(price, _unitCalc, rate.id, code);
    else D.db.prepare("UPDATE operations SET c_rate=?, calc=COALESCE(NULLIF(calc,''),?), priced_by='agreement', agreed_rate_id=? WHERE code=?").run(price, _unitCalc, rate.id, code);
    D.bump(); D.audit('system', 'oc_price_agreement', 'operations', code, { contract: f.open_contract, rate_id: rate.id, unit: rate.unit, price });
  } catch (e) { console.error('ocprice:', e && e.message); }
  return { priced_by: 'agreement', rate_id: rate.id, unit: rate.unit, price };
}
module.exports = { applyOnCreate, ensure };
