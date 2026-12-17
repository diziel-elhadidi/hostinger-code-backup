'use strict';
// بند ٣٨ (مراجعة 05 + قرار٤): المحاور شغالة كاملة للموظف (فلاج صريح staff:true)، ومقفولة على العميل والواجهة العامة مع تنبيه
require('./_harness').prepare('tons38');
const PR = require('../pricing');
let fails = 0; const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
const bad = (m) => { throw new Error(m); };
const base = JSON.parse(JSON.stringify(PR.defaults())); base.enabled = true; base.public_on = true;
const cfg = (rows) => Object.assign({}, base, { axles: { on: true, options: rows } });
const q = (c, tons, axles, opts) => { try { return PR.quote(c, Object.assign({ km: 300, tons }, axles === undefined ? {} : { axles }), bad, opts); } catch (e) { return { err: e.message }; } };
const undecided = cfg([{ n: 4, label: '٤ محاور', max_tons: 0, mult: 1, add: 0 }]);
const priced = cfg([{ n: 4, label: '٤ محاور', max_tons: 10, mult: 2, add: 500 }]);
const STAFF = { staff: true };

// --- الموظف: المعامل والإضافة والحد الأقصى زي ما كانوا ---
const plain = q(priced, 20), st = q(priced, 20, 4, STAFF);
ok(st.price > plain.price && st.axles === 4 && st.max_tons === 10 && !st.axles_ignored, 'موظف: المعامل والإضافة والحد بيتطبقوا', [plain.price, st.price, st.axles, st.max_tons, st.err]);
ok(st.over_capacity && st.over_capacity.basis === 'axles', 'موظف: تخطي حد المحاور basis=axles', st.over_capacity);
ok(PR.publicOptions(priced, STAFF).axles.join() === '4', 'موظف: قايمة المحاور ظاهرة', PR.publicOptions(priced, STAFF).axles);
ok(!!q(undecided, 20, 99, STAFF).err, 'موظف: رقم محاور غلط لسه بيترفض', q(undecided, 20, 99, STAFF));
ok(q(undecided, 100, 4, STAFF).over_capacity.basis !== 'axles', 'موظف: صف max_tons=0 مش حد سعة', q(undecided, 100, 4, STAFF).over_capacity);

// --- العميل والعام: مقفولة (من غير أي فلاج) ---
const t = q(undecided, 60);
ok(!t.err && t.trucks === Math.ceil(60 / t.truck_capacity), 'عميل بالطن بس: العربيات من السعة', t);
for (const c of [undecided, priced]) {
  const name = c === priced ? 'صف فيه حد وسعر' : 'صف max_tons=0';
  const small = q(c, 20), old = q(c, 20, 4);
  ok(!old.err && old.price === small.price && !old.axles && !old.max_tons, 'عميل axles=4 (' + name + '): سعر الطن بس', [small.price, old.price, old.err]);
  const big = q(c, 100, 4), pub = PR.publicQuote(c, big);
  ok(!big.err && (!big.over_capacity || big.over_capacity.basis !== 'axles') && big.axles_ignored.over_max_known === true, 'عميل axles=4 و١٠٠ طن (' + name + '): basis مش axles ومتسجل', [big.over_capacity, big.axles_ignored, big.err]);
  ok(/محاور/.test(pub.warn || '') && !!pub.axles_ignored, 'التنبيه واصل في رد الواجهة العامة (' + name + ')', [pub.warn, pub.axles_ignored]);
}
ok(!q(undecided, 20, 99).err, 'عميل: رقم محاور غريب مايكسرش', q(undecided, 20, 99));
ok(q(priced, 20, 4, { staff: 'yes' }).axles === null, 'الفلاج لازم true صريحة', q(priced, 20, 4, { staff: 'yes' }).axles);
ok(q(priced, 20, 4, undefined).price === plain.price && PR.publicOptions(priced).axles.length === 0, 'من غير فلاج = واجهة عامة', PR.publicOptions(priced).axles);
console.log(fails ? 'FAILED ' + fails : 'OK'); process.exit(fails ? 1 : 0);
