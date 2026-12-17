'use strict';
// بند ٣٨ (قرار محمد ١٧-١٢): العميل بيدخل طن بس · max_tons=0 «مش متقرر» · axles من عميل قديم ما تتحسبش ومتعديش صامتة
require('./_harness').prepare('tons38');
const D = require('../db'); const PR = require('../pricing');
let fails = 0; const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
const bad = (m) => { throw new Error(m); };
const base = JSON.parse(JSON.stringify(PR.defaults())); base.enabled = true; base.public_on = true;
const cfg = (rows) => Object.assign({}, base, { axles: { on: true, options: rows } });
const q = (c, tons, axles) => { try { return PR.quote(c, Object.assign({ km: 300, tons }, axles === undefined ? {} : { axles }), bad); } catch (e) { return { err: e.message }; } };
const undecided = cfg([{ n: 4, label: '٤ محاور', max_tons: 0, mult: 1, add: 0 }]);
const priced = cfg([{ n: 4, label: '٤ محاور', max_tons: 10, mult: 2, add: 500 }]);

const t = q(undecided, 60);
ok(!t.err && t.trucks > 1 && t.truck_capacity > 0 && t.trucks === Math.ceil(60 / t.truck_capacity), 'طلب بالطن بس: النظام بيحدد عدد العربيات من السعة', t);
for (const c of [undecided, priced]) {
  const name = c === priced ? 'صف محاور قديم فيه حد وسعر' : 'صف max_tons=0';
  const small = q(c, 20), old = q(c, 20, 4);
  ok(!old.err && old.price === small.price && old.trucks === small.trucks && !old.axles && !old.max_tons, 'axles=4 (' + name + '): نفس سعر وعربيات الطن بس', [small.price, old.price, old.err, old.axles, old.max_tons]);
  const big = q(c, 100, 4);
  ok(!big.err && (!big.over_capacity || big.over_capacity.basis !== 'axles'), 'axles=4 (' + name + '): basis مش axles', big.over_capacity || big.err);
  ok(!!big.axles_ignored && big.axles_ignored.over_max_known === true && /محاور/.test(big.warn || ''), 'axles=4 وحمولة ١٠٠ طن (' + name + '): مش صامت', [big.axles_ignored, big.warn]);
}
const s = q(undecided, 20, 4); ok(!!s.axles_ignored && s.axles_ignored.over_max_known === false, 'axles=4 بحمولة صغيرة: متسجل إنها اتجاهلت', s.axles_ignored);
const junk = q(undecided, 20, 99); ok(!junk.err, 'رقم محاور غريب من عميل قديم مايكسرش الطلب', junk.err);
ok(PR.publicOptions(priced).axles.length === 0, 'الواجهة العامة من غير محاور حتى لو الإعدادات فيها', PR.publicOptions(priced).axles);
ok(!q(priced, 20, 4).axle_label && PR.publicQuote(priced, q(priced, 100, 4)).warn, 'التنبيه بيوصل في رد الواجهة العامة', PR.publicQuote(priced, q(priced, 100, 4)));
const inBody = q(priced, 20); const forged = PR.quote(priced, { km: 300, tons: 20, axles: 4, opts: { axles: 'apply' } }, bad);
ok(forged.price === inBody.price, 'فلاج جوه جسم الطلب مالوش أثر', [forged.price, inBody.price]);

// ---- ناحية الموظف: المحاور كاملة ----
const sq = (c, tons, axles) => { try { return PR.quote(c, { km: 300, tons, axles }, bad, { axles: 'apply' }); } catch (e) { return { err: e.message }; } };
const plain = q(priced, 8), staff = sq(priced, 8, 4);
ok(!staff.err && staff.axles === 4 && staff.axle_label === '٤ محاور' && staff.max_tons === 10, 'موظف: المحور متطبق وحده الأقصى', [staff.err, staff.axles, staff.max_tons]);
ok(!staff.err && staff.price > plain.price && !staff.axles_ignored, 'موظف: المعامل والإضافة داخلين في السعر', [plain.price, staff.price]);
const over = sq(priced, 15, 4);
ok(!!over.over_capacity && over.over_capacity.basis === 'axles' && over.over_capacity.cap === 10, 'موظف: فوق حد المحور فيه تنبيه بأساس axles', over.over_capacity || over.err);
ok(/مش متعرّف/.test(sq(priced, 8, 7).err || ''), 'موظف: محور مش متعرّف مرفوض', sq(priced, 8, 7).err);
ok(PR.publicOptions(priced, { axles: 'apply' }).axles.join() === '4', 'موظف: قايمة المحاور ظاهرة', PR.publicOptions(priced, { axles: 'apply' }).axles);
console.log(fails ? 'FAILED ' + fails : 'OK'); process.exit(fails ? 1 : 0);
