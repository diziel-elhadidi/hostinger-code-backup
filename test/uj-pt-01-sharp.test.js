'use strict';
// uj-pt-01-sharp.test.js — UJ-PT-01 «مخزون قطع الغيار»
// الرصيد محسوب من الحركات فقط (مفيش رصيد مكتوب)، وكل صنف تابع لمخزن، ونفس الكود في مخزنين = صنفين برصيدين منفصلين.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-pt01-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'parts'));

// مخزنين مختلفين
const whA = P.warehouses()[0].id;
const whB = P.saveWarehouse({ code: 'WH-T1', name: 'مخزن تاجر', owner: 'OWN-T1' }).id;
ok(!!whA && !!whB && whA !== whB, 'فيه مخزن ديزل ومخزن تاني مستقل', { whA, whB });

// ١) صنف من غير مخزن مرفوض
let noWh = null;
try { P.saveItem({ code: 'X-1', name: 'بلا مخزن' }); } catch (e) { noWh = e; }
ok(noWh && noWh.status === 400, 'صنف من غير مخزن مرفوض ٤٠٠', noWh && noWh.message);

// ٢) نفس الكود في المخزنين = صنفين
const iA = P.saveItem({ warehouse_id: whA, code: 'P-1', name: 'فلتر زيت', min_qty: 2, reorder_qty: 5 });
const iB = P.saveItem({ warehouse_id: whB, code: 'P-1', name: 'فلتر زيت', min_qty: 2, reorder_qty: 5 });
ok(iA.id !== iB.id, 'نفس الكود في مخزنين = صنفين مختلفين', { a: iA.id, b: iB.id });

// ٣) الرصيد من الحركات
P.move({ warehouse_id: whA, item: 'P-1', kind: 'in', qty: 10 });
P.move({ warehouse_id: whA, item: 'P-1', kind: 'out', qty: 3 });
const sA = P.stockOf(whA, 'P-1'), sB = P.stockOf(whB, 'P-1');
ok(sA.qty === 7 && sA.in === 10 && sA.out === 3, 'رصيد المخزن أ = ١٠ داخل − ٣ خارج = ٧', sA);
ok(sB.qty === 0, 'ورصيد المخزن ب لسه صفر — مفيش خلط بين المخزنين', sB);

// ٤) مفيش رصيد مكتوب على الصنف
const cols = D.db.prepare('PRAGMA table_info(part_items)').all().map((c) => c.name);
ok(cols.indexOf('qty') < 0 && cols.indexOf('stock') < 0 && cols.indexOf('balance') < 0, 'مفيش عمود رصيد مخزّن على part_items', cols.filter((c) => /qty|stock|bal/i.test(c)));

// ٥) صرف أكبر من الرصيد مرفوض
let over = null;
try { P.move({ warehouse_id: whA, item: 'P-1', kind: 'out', qty: 8 }); } catch (e) { over = e; }
ok(over && over.status === 400, 'صرف ٨ من رصيد ٧ مرفوض', over && over.message);
ok(P.stockOf(whA, 'P-1').qty === 7, 'والرصيد ما اتغيّرش بعد المحاولة', P.stockOf(whA, 'P-1').qty);

// ٦) قايمة المخزن بتعرض صنفه ورصيده بس
const rowsA = P.items({ warehouse_id: whA });
ok(rowsA.length === 1 && rowsA[0].code === 'P-1' && rowsA[0].stock === 7, 'قايمة المخزن أ فيها الصنف برصيد ٧ بس', rowsA.map((r) => ({ c: r.code, s: r.stock })));

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
