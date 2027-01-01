'use strict';
// ============================================================================
// test/OWNER-NO-AGENT-COMMISSION.test.js — ٢ يناير ٢٠٢٧
//   قرار محمد (٢ يناير ٢٠٢٧ ١٢:١٠ص): «المالك بيشوف الفلوس بتاعته وحساب التأمين فقط
//   مايشوفش عمولة الوكيل».
//   الفلترة **على السيرفر**: الرد اللي بيروح لجهاز المالك مالوش أي مفتاح فيه نسبة الوكيل
//   ولا مبلغه ولا اسمه — مش مخفية في الواجهة.
//   المفحوص هنا هو نفس الكائن اللي الـendpoint بيبعته بالحرف:
//     appapi.js  →  `{ prices: L.marginsFor('owner', o.code) }`  (GET agent-prices)
//   الضابط الموجب: نفس الدالة بحساب الوكيل **لسه** بترجّع نسبته ومبلغه (مانكسرش شغل الوكيل).
//   التشغيل: node test/OWNER-NO-AGENT-COMMISSION.test.js
// ============================================================================
const H = require('./_evharness').boot('owner-no-agent');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : ''))); };
const D = H.D;

// ---- الفيكستشر: مالك · وكيل · عربية عليها وكيل · نقلة معتمدة بسعر مورد ----
H.ins('parties', { code: 'OW-1', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', active: 1 });
H.ins('parties', { code: 'AG-1', name: 'وكيل أسيوط', type: 'مورد', status: 'نشط', approval: 'معتمد', active: 1 });
H.ins('agents', { code: 'AG-1', name: 'وكيل أسيوط', own_party: 'AG-1', status: 'نشط', trip_pct: 2 });
H.ins('trucks', { code: 'TR-OW1', head_plate: 'OWA-123', type: 'تريلا ستارة', status: 'نشط', supplier: 'OW-1', agent: 'AG-1' });
H.ins('truck_agents', { truck: 'TR-OW1', agent: 'AG-1', party: 'OW-1', status: 'active', created_at: D.now() });
H.ins('operations', {
  code: 'OP-OW1', truck: 'TR-OW1', supplier: 'OW-1', status: 'تم التسليم', approval: 'معتمد',
  start_date: '2027-01-02', delivery_date: '2027-01-02', from_place: 'القاهرة', to_place: 'أسيوط',
  s_rate: 80000, s_cur: 'EGP', is_test: 0
});
D.bump();

const L = require('../links');
const K = require('../compute');
try { K.computeAll(); } catch (e) { }

const ownerRows = L.marginsFor('owner', 'OW-1') || [];
const agentRows = L.marginsFor('agent', 'AG-1') || [];
const row = ownerRows[0] || {};
const keys = Object.keys(row);

// ---- ١) المالك: مفيش أي أثر لعمولة الوكيل في الرد ----
t('٠) المالك عنده صف على النقلة', ownerRows.length === 1, ownerRows.length);
const banned = ['agent', 'agent_name', 'agent_amount', 'pct', 'commission', 'commission_pct'];
const leaked = banned.filter((k) => keys.includes(k));
t('١) ★ مفيش أي مفتاح لعمولة الوكيل في رد المالك', leaked.length === 0, { leaked, keys });
const raw = JSON.stringify(ownerRows);
t('٢) ★ ومفيش أي قيمة أو اسم وكيل متسرب في النص كله', !/وكيل أسيوط/.test(raw) && !/"agent"/.test(raw), raw.slice(0, 240));
t('٣) المالك شايف سعره وصافيه', Number(row.price) === 80000 && Number(row.owner_net) === 80000, { price: row.price, owner_net: row.owner_net });
t('٤) وقراره لسه متاح (الموافقة/الرفض زي ما هي)', row.can_decide === true, row.can_decide);
t('٥) ونصيبه محسوب (my) زي ما هو', !!(row.my && typeof row.my.due === 'number'), row.my);

// ---- ٢) الوكيل: لسه شايف عمولته هو (مانكسرش شغله) ----
const arow = agentRows[0] || {};
t('٦) ★ الوكيل لسه بيشوف نسبته ومبلغه', Number.isFinite(Number(arow.pct)) && Number.isFinite(Number(arow.agent_amount)), { pct: arow.pct, amount: arow.agent_amount });
// الوكيل يشوف سعر الرحلة وعمولته هو — مش تفصيل توزيع المالك (نصيبه وعهدة السواق)
// الوكيل بيشوف نصيبه هو (`my` = حصته)، مش حصة المالك ولا عهدة السواق
t('٧) نصيب الوكيل الظاهر هو حصته هو مش حصة المالك', !!(arow.my && /وكيل/.test(String(arow.my.label || ''))) && !('driver' in arow), { my: arow.my, driver: arow.driver });

// ---- ٣) التوزيع نفسه ما اتلمسش: نفس أرقام المالك قبل وبعد ----
t('٨) صافي المالك = سعر المورد كامل (عمولة الوكيل على ديزل مش عليه)', Number(row.owner_net) === Number(row.price), { net: row.owner_net, price: row.price });

// ---- ٤) سطر التأمين للمالك (٢ يناير ٢٠٢٧) ----
//   قرار محمد: المالك يشوف «الفلوس بتاعته وحساب التأمين». القيمة بتيجي من tripsplit نفسه
//   (نفس مصدر التوزيع) — مش محسوبة في الواجهة. ولازم **ماتوصلش** للوكيل.
let insRows = [], insAgent = [];
try {
  // نقلة تانية **بسعر عميل** — التأمين بيتحجز من الفرق بين سعر العميل وسعر المورد، فمن غير
  // سعر عميل مفيش قسط أصلًا. النقلة الأولى سايبينها زي ما هي عشان الفحوصات اللي فوق.
  H.ins('operations', {
    code: 'OP-OW2', truck: 'TR-OW1', supplier: 'OW-1', status: 'تم التسليم', approval: 'معتمد',
    start_date: '2027-01-02', delivery_date: '2027-01-02', from_place: 'القاهرة', to_place: 'أسيوط',
    s_rate: 80000, c_rate: 95000, s_cur: 'EGP', c_cur: 'EGP', is_test: 0
  });
  D.bump();
  const TS = require('../tripsplit');
  try { TS.saveInsurance({ pct: 0.02, base: 'trip' }); } catch (e) { }
  try { K.computeAll(); } catch (e) { }
  insRows = (L.marginsFor('owner', 'OW-1') || []).filter((r) => r.operation === 'OP-OW2');
  insAgent = (L.marginsFor('agent', 'AG-1') || []).filter((r) => r.operation === 'OP-OW2');
} catch (e) { t('٩ب) tripsplit متاح', false, String(e.message).slice(0, 120)); }
const irow = insRows[0] || {};
t('١٠) ★ المالك بيشوف سطر قسط التأمين ومبلغه', !!(irow.insurance && typeof irow.insurance.amount === 'number'), irow.insurance || Object.keys(irow));
t('١١) ★ والوكيل مابيشوفش سطر تأمين المالك', !(insAgent[0] && insAgent[0].insurance), (insAgent[0] || {}).insurance);
t('١٢) المبلغ اللي بيظهر للمالك = نفس اللي في التوزيع (مش رقم محسوب في الواجهة)', (() => {
  try { const TS2 = require('../tripsplit'); const sp = TS2.splitOf(TS2.computedOp('OP-OW2')) || {}; return Math.abs((+irow.insurance.amount || 0) - (+sp.owner_insurance || 0)) < 0.01; } catch (e) { return false; }
})(), { shown: irow.insurance && irow.insurance.amount });

console.log('\nOWNER-NO-AGENT-COMMISSION: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done(null, { pass, fail });
