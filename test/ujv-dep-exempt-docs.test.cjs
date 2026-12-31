// UJ-DEP-EXEMPT-DOCS — الإعفاء من العربون = فئة «شركة» + بيانات كاملة (قرار محمد 282241170 · ٢٨ ديسمبر ٢٠٢٦)
// بيمسك السلوك على البوابة بس (مش الموديول الجديد) عشان يشتغل على الأب والفرع.
const H = require('./_evharness').boot('ujv-dep-exempt-docs');
const D = H.D, PG = require('../paygate');
const assert = require('assert');
D.setSetting('move_pay_gate_mode', 'block'); if (D.bump) D.bump();
let n = 0;
function party(cls, full) {
  n += 1; const code = 'PD-' + n;
  const row = { code, name: code, type: 'عميل', client_class: cls, status: 'نشط', phone: '+2010000000' + n };
  if (full) Object.assign(row, { commercial_reg: 'CR' + n, tax_no: 'TX' + n, address: 'القاهرة' });
  H.ins('parties', row);
  if (full) {
    H.ins('users', { username: 'pu' + n, name: 'pu' + n, role: 'client', party: code, phone: row.phone, phone_verified: '1', active: 1 });
    H.ins('client_contracts', { party_code: code, kind: 'نقل', status: 'موقّع', signed_at: '2026-12-27T10:00:00Z', contract_no: 'CC-' + n, created_at: '2026-12-27T09:00:00Z' });
  }
  if (D.bump) D.bump();
  return code;
}
function move(code, cls) {
  return PG.checkMove(code, { maps: { ops: new Map([[code, { code, status: 'تحت التشغيل', c_class: cls, client: code, client_price: 1000, c_cur: 'EGP' }]]) }, R: { ledger: [] } });
}
// ١) شركة من غير أي بيانات: بتدفع عربون (كانت معفية)
let c = party('شركة', false);
let r = move(c, 'شركة');
assert.strictEqual(r.why === 'CLIENT_EXEMPT', false, 'شركة بلا بيانات = عربون — الفعلي ' + r.why);
assert.ok(r.required > 0, 'العربون المطلوب > ٠ — الفعلي ' + r.required);
// ٢) مصنع بكل البيانات: بتدفع عربون (طلع من الإعفاء)
c = party('مصنع', true);
r = move(c, 'مصنع');
assert.strictEqual(r.why === 'CLIENT_EXEMPT', false, 'مصنع = عربون — الفعلي ' + r.why);
// ٣) شركة بكل البيانات: معفية
c = party('شركة', true);
r = move(c, 'شركة');
assert.strictEqual(r.ok, true, 'شركة كاملة = معفية');
assert.strictEqual(r.why, 'CLIENT_EXEMPT', 'السبب إعفاء — الفعلي ' + r.why);
console.log('UJ-DEP-EXEMPT-DOCS PASS', JSON.stringify({ cases: n }));
H.done(null, { pass: 5 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
