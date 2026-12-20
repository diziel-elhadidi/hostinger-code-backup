'use strict';
// ============================================================================
// بنود قطع الغيار والمخزون — UJ-PT-01 (مخزون) · UJ-PT-02 (حركة صرف) · UJ-PT-03 (حد إعادة الطلب)
//   node test/uj-pt-parts.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-pt-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'parts'));
const user = { username: 'store_test', role: 'operations', name: 'المخزن' };

// ---------- UJ-PT-01 ----------
const saved = P.saveItem({ code: 'PT-BRK-01', name: 'طقم فرامل', name_en: 'Brake kit', unit: 'طقم', min_qty: 5, reorder_qty: 10, location: 'مخزن الجيزة' }, user);
ok(saved && saved.created === true, 'UJ-PT-01 · الصنف اتسجل في المخزون', JSON.stringify(saved));
ok(P.stockOf('PT-BRK-01').qty === 0, 'UJ-PT-01 · رصيد الصنف الجديد صفر (مفيش رقم مكتوب بإيد)');
const inn = P.move({ item: 'PT-BRK-01', kind: 'in', qty: 10, unit_cost: 850 }, user);
ok(inn.stock === 10, 'UJ-PT-01 · التوريد بيرفع الرصيد', inn.stock);
const items = P.items({});
ok(items.length === 1 && items[0].code === 'PT-BRK-01' && items[0].stock === 10, 'UJ-PT-01 · قايمة المخزون بترجع الصنف برصيده', JSON.stringify(items.map((x) => ({ c: x.code, s: x.stock }))));

// ---------- UJ-PT-02 ----------
const out = P.move({ item: 'PT-BRK-01', kind: 'out', qty: 3, truck: 'TR-1', operation: 'OP-9', note: 'صرف لعربية' }, user);
ok(out.stock === 7 && out.qty === 3, 'UJ-PT-02 · الصرف بيقلل الرصيد', out.stock);
const mv = P.movesOf('PT-BRK-01', 10);
ok(mv.length === 2 && mv[0].kind === 'out' && mv[0].truck === 'TR-1' && mv[0].operation === 'OP-9', 'UJ-PT-02 · الحركة مسجّلة بالعربية والنقلة ومين صرف', JSON.stringify(mv[0] && { k: mv[0].kind, t: mv[0].truck, o: mv[0].operation, by: mv[0].by }));
ok(mv[0].by === 'store_test', 'UJ-PT-02 · الحركة باسم اللي صرف');
let over = null;
try { P.move({ item: 'PT-BRK-01', kind: 'out', qty: 99 }, user); } catch (e) { over = e; }
ok(over && over.status === 400 && /الرصيد المتاح/.test(over.message), 'UJ-PT-02 · صرف أكبر من الرصيد مرفوض برسالة فيها المتاح', over && over.message);
let badQty = null;
try { P.move({ item: 'PT-BRK-01', kind: 'out', qty: 0 }, user); } catch (e) { badQty = e; }
ok(badQty && badQty.status === 400, 'UJ-PT-02 · كمية صفر مرفوضة');
ok(P.stockOf('PT-BRK-01').qty === 7, 'UJ-PT-02 · المحاولات المرفوضة ما غيّرتش الرصيد');

// ---------- UJ-PT-03 ----------
ok(P.reorderList().length === 0, 'UJ-PT-03 · الرصيد ٧ فوق الحد (٥) = مش محتاج طلب');
P.move({ item: 'PT-BRK-01', kind: 'out', qty: 2 }, user);   // الرصيد ٥ = عند الحد
const rl = P.reorderList();
ok(rl.length === 1 && rl[0].code === 'PT-BRK-01', 'UJ-PT-03 · الصنف عند الحد الأدنى بيظهر في قايمة الطلب', JSON.stringify(rl));
ok(rl[0].need_order === 5, 'UJ-PT-03 · كمية الطلب = كمية إعادة الطلب − الرصيد', rl[0].need_order);
const it = P.items({})[0];
ok(it.below_min === true, 'UJ-PT-03 · علامة «تحت الحد» على الصنف');
// الحد من بيانات الصنف مش من الكود
P.saveItem({ code: 'PT-BRK-01', name: 'طقم فرامل', unit: 'طقم', min_qty: 1, reorder_qty: 4 }, user);
ok(P.reorderList().length === 0, 'UJ-PT-03 · تغيير الحد من بيانات الصنف بيغيّر القايمة فورًا (مفيش رقم مدفون)');
// تنبيه المخزن
const nt = P.notifyReorder();
ok(typeof nt === 'number', 'UJ-PT-03 · تنبيه المخزن بيرجع عدد (صفر لو مفيش مستخدمين)', nt);

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
