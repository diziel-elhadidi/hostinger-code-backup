'use strict';
// uj-pt-03-sharp.test.js — UJ-PT-03 «حد إعادة الطلب»
// الحد والكمية بيتحسبوا من بيانات الصنف نفسه (min_qty / reorder_qty) ورصيد الحركات — مفيش رقم مكتوب في مكان تاني.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-pt03-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const P = require(path.join(ROOT, 'parts'));
const wh = P.warehouses()[0].id;

P.saveItem({ warehouse_id: wh, code: 'R-LOW', name: 'طقم فرامل', min_qty: 4, reorder_qty: 10 });
P.saveItem({ warehouse_id: wh, code: 'R-OK', name: 'مساحات', min_qty: 2, reorder_qty: 6 });
P.move({ warehouse_id: wh, item: 'R-LOW', kind: 'in', qty: 3 });
P.move({ warehouse_id: wh, item: 'R-OK', kind: 'in', qty: 9 });

const low = P.items({ warehouse_id: wh }).find((x) => x.code === 'R-LOW');
const fine = P.items({ warehouse_id: wh }).find((x) => x.code === 'R-OK');
ok(low.below_min === true, 'الصنف اللي رصيده ٣ تحت الحد ٤ → below_min', low && { s: low.stock, m: low.min_qty });
ok(low.need_order === 7, 'need_order = ١٠ − ٣ = ٧ من بيانات الصنف نفسه', low && low.need_order);
ok(fine.below_min === false, 'الصنف اللي رصيده ٩ فوق الحد ٢ → مش below_min', fine && { s: fine.stock, m: fine.min_qty });
ok(fine.need_order === null, 'ومفيش كمية مطلوبة لصنف فوق الحد', fine && fine.need_order);

const list = P.reorderList(wh);
ok(list.length === 1 && list[0].code === 'R-LOW', 'قايمة إعادة الطلب فيها الصنف الناقص بس', list.map((x) => x.code));
ok(list[0].supplier === null && list[0].location === null && list[0].stock === 3, 'الصف جاي من بيانات الصنف (مخزن/رصيد) مش من قايمة ثابتة', list[0]);

// الحد صفر = الصنف مايظهرش طول ما فيه رصيد
P.saveItem({ warehouse_id: wh, code: 'R-ZERO', name: 'زيت', min_qty: 0, reorder_qty: 2 });
P.move({ warehouse_id: wh, item: 'R-ZERO', kind: 'in', qty: 1 });
ok(P.reorderList(wh).map((x) => x.code).indexOf('R-ZERO') < 0, 'حد صفر + رصيد ١ = مش في قايمة إعادة الطلب', P.reorderList(wh).map((x) => x.code));

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
