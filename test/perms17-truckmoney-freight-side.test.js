'use strict';
// test/perms17-truckmoney-freight-side.test.js — PERMS-17 · UJ-TRUCK-05 (نولون الوكيل)
// العيب: SEE_FREIGHT = admin/executive/operations/ops_mgr/FINANCE — الوكيل مش شايف نولون عربيته.
// الإصلاح: صاحب العربية/الوكيل يدخل على عربيته، وسطر النولون يظهر له؛ الربحية (UJ-TRUCK-06) لسه قرار.
const H = require('./_perms17');
H.setOwners({ 'OW-1': ['TR-1'] });
const TM = require('../truckmoney');

const OWNER1 = { id: 2, username: 'ow1', role: 'portal', party: 'OW-1' };
const STAFF = { id: 1, username: 'op1', role: 'operations' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

const trip = (code, truck) => ({ code, truck, plate: 'X-1', status: 'تم التسليم', c_cur: 'EGP', s_cur: 'EGP', c_rate: 1000, s_rate: 800, qty: 10, client_price: 10000, supplier_price: 8000, margin: 2000, margin_pct: 20, _due: true, _o1: 'OW-1' });
H.setCompute({ R: { offers: [], operations: [trip('OP-1', 'TR-1'), trip('OP-2', 'TR-9')] }, maps: { off: new Map(), par: new Map(), ops: new Map([['OP-1', trip('OP-1', 'TR-1')], ['OP-2', trip('OP-2', 'TR-9')]]), trk: new Map() } });

(async () => {
  let r = await H.call(TM.route, H.ctx(['truck-money', 'OP-1'], 'GET', OWNER1));
  H.ok(H.passed(r) && r.sent && r.sent.code === 200, 'UJ-TRUCK-05: صاحب العربية يقرا سطور نقلة على عربيته → 200 (كان 403)', r.err && r.err.message);
  H.ok(r.sent && r.sent.b && r.sent.b.can && r.sent.b.can.freight === true, 'سطر النولون ظاهر لصاحب العربية', r.sent && r.sent.b && r.sent.b.can);
  H.ok(r.sent && r.sent.b && r.sent.b.can && r.sent.b.can.profit === false, 'UJ-TRUCK-06: الربحية لسه مقفولة (قرار محمد)', r.sent && r.sent.b && r.sent.b.can);
  r = await H.call(TM.route, H.ctx(['truck-money', 'OP-2'], 'GET', OWNER1));
  H.ok(!!r.err && r.err.status === 403, 'نقلة على عربية مش بتاعته → 403', r.err && r.err.message);
  r = await H.call(TM.route, H.ctx(['truck-money', 'OP-2'], 'GET', STAFF));
  H.ok(H.passed(r), 'التشغيل زي ما هو → 200');
  r = await H.call(TM.route, H.ctx(['truck-money', 'OP-1'], 'GET', DRIVER));
  H.ok(!!r.err && r.err.status === 403, 'السواق ممنوع من سطور النولون');
  H.done('PERMS17-TRUCKMONEY');
})();
