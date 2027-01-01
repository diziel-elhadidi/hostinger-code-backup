'use strict';
// ============================================================================
// test/PORTAL-SHIPMENT-OWNER-NO-LEAK.test.js — ٢ يناير ٢٠٢٧
//   قرار محمد: «المالك بيشوف الفلوس بتاعته وحساب التأمين فقط مايشوفش عمولة الوكيل».
//   المفحوص هنا هو **نفس الكائن** اللي `oneShipment` (portal.js) بيرجّعه لشاشة المالك
//   وبيتبعت لجهازه — مش الواجهة المخفية. أي مفتاح فيه سعر العميل أو عمولة الوكيل أو
//   عهدة السواق = تسريب، لأنه بيوصل للجهاز ويبان في Network.
//   التشغيل: node test/PORTAL-SHIPMENT-OWNER-NO-LEAK.test.js
// ============================================================================
const H = require('./_evharness').boot('owner-shipment-leak');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : ''))); };
const D = H.D;

H.ins('parties', { code: 'OW-1', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', active: 1 });
H.ins('parties', { code: 'AG-1', name: 'وكيل أسيوط', type: 'مورد', status: 'نشط', approval: 'معتمد', active: 1 });
H.ins('agents', { code: 'AG-1', name: 'وكيل أسيوط', own_party: 'AG-1', status: 'نشط', trip_pct: 2 });
H.ins('trucks', { code: 'TR-OW1', head_plate: 'OWA-123', type: 'تريلا ستارة', status: 'نشط', supplier: 'OW-1', agent: 'AG-1', owner1: 'OW-1' });
H.ins('truck_agents', { truck: 'TR-OW1', agent: 'AG-1', party: 'OW-1', status: 'active', created_at: D.now() });
H.ins('operations', {
  code: 'OP-OW2', truck: 'TR-OW1', supplier: 'OW-1', status: 'تم التسليم', approval: 'معتمد',
  start_date: '2027-01-02', delivery_date: '2027-01-02', from_place: 'القاهرة', to_place: 'أسيوط',
  s_rate: 80000, c_rate: 95000, s_cur: 'EGP', c_cur: 'EGP', is_test: 0
});
D.bump();
try { require('../tripsplit').saveInsurance({ pct: 0.02, base: 'trip' }); } catch (e) { }
try { require('../compute').computeAll(); } catch (e) { }

const P = require('../portal');
let s = null, err = null;
try { s = P.oneShipment({ party: 'OW-1', role: 'owner', name: 'مالك العربية', type: 'مالك فرد', perms: JSON.stringify({ owner: true, accounts: true, map: true }) }, 'OP-OW2'); } catch (e) { err = e; }
t('٠) الكائن اتبنى من غير كراش', !!s && !err, err && (err.name + ': ' + err.message));
const raw = JSON.stringify(s || {});
const keys = Object.keys(s || {});

// ---- ١) مفيش سعر عميل ولا فاتورة ----
const bannedMoney = ['client_price', 'c_rate', 'c_cur', 'invoice', 'client_invoice', 'cinv', 'cp_admin', 'c_vat_amt', 'client_account', 'split_client_account', 'breakdown'];
const leaked = bannedMoney.filter((k) => keys.includes(k));
t('١) ★ مفيش سعر عميل ولا بنود فاتورته في كائن المالك', leaked.length === 0, { leaked, keys });
t('٢) ★ ومفيش قيمته في النص (95,000 مش موجودة)', !/95000/.test(raw), raw.slice(0, 200));

// ---- ٢) مفيش عمولة وكيل ----
const bannedAgent = ['agent', 'agent_name', 'agent_amount', 'agent_commission', 'agent_take', 'pct', 'commission'];
const leakedA = bannedAgent.filter((k) => keys.includes(k));
t('٣) ★ مفيش أي مفتاح عمولة وكيل', leakedA.length === 0, { leakedA });
t('٤) ★ ومفيش اسم الوكيل في الرد', !/وكيل أسيوط/.test(raw), raw.slice(0, 200));

// ---- ٣) المالك بيشوف فلوسه + التأمين ----
t('٥) سعر العربية اللي بيشوفه = سعر المورد (80,000) مش سعر العميل', Number(s && s.price) === 80000, s && s.price);
t('٦) ★ وقسط التأمين موجود ومظبوط (2% × 95,000 = 1,900)', !!(s && s.insurance && Math.abs(+s.insurance.amount - 1900) < 0.01), s && s.insurance);
t('٧) والقسط اللي بيشوفه = اللي في التوزيع بالحرف', (() => {
  try { const TS = require('../tripsplit'); const sp = TS.splitOf(TS.computedOp('OP-OW2')) || {}; return Math.abs((+s.insurance.amount || 0) - (+sp.owner_insurance || 0)) < 0.01; } catch (e) { return false; }
})(), s && s.insurance);

// ---- ٤) العهدة وتليفون السواق ----
// CUSTODY-PAYER: العهدة بتظهر للدافع بس — فالمفحوص هو **المبلغ**، مش وجود المفتاح
t('٨) مفيش مبلغ عهدة على المالك (مش هو الدافع)', s && (s.custody_amount == null || s.custody_amount === 0), s && { amt: s.custody_amount, payer: s.custody_payer });
t('٩) مفيش تليفون سواق', !keys.includes('driver_phone'), s && s.driver_phone);

console.log('\nPORTAL-SHIPMENT-OWNER-NO-LEAK: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done(null, { pass, fail });
