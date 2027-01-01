// UJ-RATES-CONTRACT-PLAN — ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:١٠م): نطاق «العقد» في ترتيب النسب
//   بيتحل من **خطة النقل** فقط: operations.offer → contract_plan_orders.offer → plan_id.
//   نقلة مش من خطة ⇒ مفيش نطاق عقد (الترتيب: نقلة ← عميل ← إعدادات). مفيش تخمين من open_contracts/client_contracts.
const H = require('./_evharness').boot('ujv-rates-contract-plan');
const D = H.D, R = require('../rates'), assert = require('assert');
const now = D.now();
// خطة نقل + طلب متولد منها
D.db.prepare("INSERT INTO contract_plans(id,party_code,name,from_place,to_place,truck_type,total_qty,qty_unit,cur,agreed_price,status,created_at,updated_at) VALUES(7,'CL-P','خطة نقل','القاهرة','أسيوط','تريلا',10,'نقلة','EGP',5000,'معتمد',?,?)").run(now, now);
D.db.prepare("INSERT INTO contract_plan_orders(plan_id,version,offer,qty,qty_unit,price,cur,state,at) VALUES(7,1,'OF-P',1,'نقلة',5000,'EGP','open',?)").run(now);
H.ins('operations', { code: 'OP-P', offer: 'OF-P', client: 'CL-P', status: 'جاري التنفيذ' });
H.ins('offers', { code: 'OF-P', client: 'CL-P', status: 'تم الاتفاق' });
H.ins('offers', { code: 'OF-NP', client: 'CL-P', status: 'تم الاتفاق' });   // مش من خطة
H.ins('operations', { code: 'OP-NP', offer: 'OF-NP', client: 'CL-P', status: 'جاري التنفيذ' });   // مش من خطة
if (D.bump) D.bump();
// تجاوز على العقد (الخطة ٧) + على العميل
R.set('contract', '7', 'admin_fee_pct', 0.06, { by: 'acc', reason: 'خطة النقل' });
R.set('client', 'CL-P', 'admin_fee_pct', 0.05, { by: 'acc', reason: 'اتفاق عميل' });
// ١) نقلة من خطة: العقد بيفوز على العميل
const p = R.resolveFor('OP-P');
assert.strictEqual(p.admin_fee_pct.source, 'contract', 'النقلة اللي من خطة: المصدر contract — الفعلي ' + p.admin_fee_pct.source);
assert.strictEqual(p.admin_fee_pct.value, 0.06, 'قيمة العقد ٠٫٠٦ — الفعلي ' + p.admin_fee_pct.value);
assert.ok(/contract_plan_orders:7/.test(String(p.__contract_source.value)), 'مصدر النطاق العقدي متسجل (plan 7) — الفعلي ' + JSON.stringify(p.__contract_source));
// ٢) نقلة مش من خطة: مفيش نطاق عقد ⇒ العميل بيفوز
const n = R.resolveFor('OP-NP');
assert.strictEqual(n.admin_fee_pct.source, 'client', 'نقلة مش من خطة: المصدر client — الفعلي ' + n.admin_fee_pct.source);
assert.strictEqual(n.__contract_source.source, 'none', 'مفيش نطاق عقد — الفعلي ' + JSON.stringify(n.__contract_source));
// ٣) تجاوز على النقلة نفسها بيفوز على الكل
R.set('trip', 'OP-P', 'admin_fee_pct', 0.02, { by: 'ops', reason: 'نقلة' });
assert.strictEqual(R.resolveFor('OP-P').admin_fee_pct.source, 'trip', 'النقلة بيفوز على العقد');
// ٤) من غير أي تجاوز ⇒ الإعدادات
assert.strictEqual(R.resolveFor('OP-NP').agent_commission_pct.source, 'settings', 'الوكيل من الإعدادات');
console.log('UJ-RATES-CONTRACT-PLAN PASS ' + JSON.stringify({ plan_trip: { src: p.admin_fee_pct.source, val: p.admin_fee_pct.value, via: p.__contract_source.value }, non_plan: { src: n.admin_fee_pct.source }, trip_override_wins: R.resolveFor('OP-P').admin_fee_pct.source }));
H.done(null, { pass: 8 });
