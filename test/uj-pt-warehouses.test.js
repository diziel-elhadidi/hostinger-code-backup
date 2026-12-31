'use strict';
// ============================================================================
// مخازن قطع الغيار بملاك (قرار محمد ٢١ ديسمبر ٢٠٢٦)
//   • كل مخزن له مالك، والمالك يقدر يعمل أكتر من مخزن.
//   • مخزن ↔ عربيات متعدد-لمتعدد. بلا عربيات = مخزن عام لصاحب المخزن.
//   • الصنف يتبع مخزن: نفس الكود في مخزنين = صنفين برصيدين منفصلين.
//   • موظفين ديزل: قراءة وسجل. الكتابة للمالك (أو موظفي ديزل على مخازن ديزل).
//   node test/uj-pt-warehouses.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-ptw-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'parts'));
const staff = { id: 1, username: 'ops1', role: 'operations' };
const owner1 = { id: 9, username: 'ow1', role: 'portal', party: 'OW-001' };
const owner2 = { id: 10, username: 'ow2', role: 'portal', party: 'OW-002' };

// ---------- المخازن ----------
const diziel = P.warehouses(true)[0];
ok(diziel && diziel.owner === 'DIZIEL', 'مخزن ديزل الافتراضي موجود', diziel && diziel.code);
const w1 = P.saveWarehouse({ code: 'WH-OWN-1', name: 'مخزن المالك ١', owner: 'OW-001' }, staff);
const w2 = P.saveWarehouse({ code: 'WH-OWN-2', name: 'مخزن المالك ٢', owner: 'OW-001' }, staff);
ok(w1.created === true && w2.created === true, 'المالك يقدر يعمل أكتر من مخزن', [w1, w2]);
ok(P.warehouses(true).filter((w) => w.owner === 'OW-001').length === 2, 'المخزنان مسجلين لنفس المالك');

// ---------- ربط العربيات ----------
P.linkTruck(w1.id, 'TR-001', staff, true);
P.linkTruck(w1.id, 'TR-002', staff, true);
ok(P.warehouseTrucks(w1.id).length === 2, 'مخزن مربوط بعربيتين', P.warehouseTrucks(w1.id));
ok(P.warehouseTrucks(w2.id).length === 0, 'المخزن التاني بلا عربيات = مخزن عام');
P.linkTruck(w1.id, 'TR-002', staff, false);
ok(P.warehouseTrucks(w1.id).length === 1, 'فك ربط عربية', P.warehouseTrucks(w1.id));

// ---------- الصنف تابع لمخزن ----------
const a = P.saveItem({ warehouse_id: w1.id, code: 'P-1', name: 'فلتر زيت', unit: 'حبة', min_qty: 4, reorder_qty: 10 }, staff);
const b = P.saveItem({ warehouse_id: diziel.id, code: 'P-1', name: 'فلتر زيت', unit: 'حبة', min_qty: 2, reorder_qty: 6 }, staff);
ok(a.created === true && b.created === true, 'نفس الكود في مخزنين = صنفين منفصلين', [a.id, b.id]);
let dup = null;
try { const again = P.saveItem({ warehouse_id: w1.id, code: 'P-1', name: 'فلتر زيت', unit: 'حبة', min_qty: 4, reorder_qty: 10 }, staff); ok(again.updated === true, 'إعادة تسجيل نفس الكود في نفس المخزن = تحديث مش تكرار', again); } catch (e) { dup = e; }
ok(dup === null, 'التحديث ما رفعش خطأ');

// ---------- رصيد منفصل لكل مخزن ----------
P.move({ warehouse_id: w1.id, item: 'P-1', kind: 'in', qty: 8 }, staff);
const mv = P.move({ warehouse_id: w1.id, item: 'P-1', kind: 'out', qty: 5, truck: 'TR-001' }, staff);
ok(mv.stock === 3 && mv.below_min === true, 'رصيد مخزن المالك نزل لـ٣ ووصل الحد', JSON.stringify(mv));
ok(P.stockOf(diziel.id, 'P-1').qty === 0, 'مخزن ديزل متأثرش بحركة مخزن المالك');
const roW1 = P.reorderList(w1.id), roDz = P.reorderList(diziel.id);
ok(roW1.length === 1 && roW1[0].warehouse_id === w1.id, 'قايمة إعادة الطلب لمخزن المالك فيها صنفه بس', JSON.stringify(roW1.map((x) => ({ w: x.warehouse_id, c: x.code }))));
ok(roDz.every((x) => x.warehouse_id === diziel.id), 'قايمة إعادة الطلب لمخزن ديزل مالهاش علاقة بمخزن المالك', JSON.stringify(roDz.map((x) => ({ w: x.warehouse_id, c: x.code }))));

// ---------- منع الصرف على عربية مش مربوطة ----------
let notLinked = null;
try { P.move({ warehouse_id: w1.id, item: 'P-1', kind: 'in', qty: 1, truck: 'TR-999' }, staff); } catch (e) { notLinked = e; }
ok(notLinked && notLinked.status === 400 && /مش مربوطة/.test(notLinked.message), 'صرف على عربية مش مربوطة بالمخزن مرفوض', notLinked && notLinked.message);
let anyTruck = null;
try { P.move({ warehouse_id: w2.id, item: 'P-1', kind: 'in', qty: 1, truck: 'TR-777' }, staff); } catch (e) { anyTruck = e; }
ok(anyTruck === null || anyTruck.status !== 400, 'المخزن العام بيقبل أي عربية (مفيش ربط)', anyTruck && anyTruck.message);

// ---------- الصلاحيات ----------
const W1 = P.warehouseOf(w1.id), DZ = P.warehouseOf(diziel.id);
ok(P.canWrite(owner1, W1) === true, 'المالك بيكتب على مخزنه');
ok(P.canWrite(owner2, W1) === false, 'مالك تاني مايكتبش على مخزن مش بتاعه');
ok(P.canWrite(staff, W1) === false, 'موظف ديزل مايعدلش مخزون مالك');
ok(P.canRead(staff, W1) === true, 'موظف ديزل بيقرا سجل كل المخازن');
ok(P.canWrite(staff, DZ) === true, 'موظف ديزل بيكتب على مخزن ديزل');
ok(P.canRead(owner1, DZ) === false, 'المالك مايقراش مخزن ديزل');
ok(P.canRead(owner1, W1) === true, 'المالك بيقرا مخزنه');

// ---------- التنبيه لصاحب المخزن بس ----------
const NT = require(path.join(ROOT, 'notify'));
const sent = [];
const origNotify = NT.notify;
NT.notify = (ids, n) => { sent.push({ ids: ids.slice(), n }); return ids.length; };
const origParty = NT.party, origStaff = NT.staff;
NT.party = (code) => (code === 'OW-001' ? [9] : []);
NT.staff = () => [1, 2];
P.notifyReorder(w1.id);
ok(sent.length === 1 && sent[0].ids.length === 1 && sent[0].ids[0] === 9, 'تنبيه حد إعادة الطلب بيروح لصاحب المخزن بس', JSON.stringify(sent.map((s) => s.ids)));
NT.notify = origNotify; NT.party = origParty; NT.staff = origStaff;

console.log((fail === 0 ? 'OK ' : 'FAIL ') + 'uj-pt-warehouses: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail === 0 ? 0 : 1);
