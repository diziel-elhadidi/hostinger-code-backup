'use strict';
// ============================================================================
// CLIENT-TRANSPORT-PLAN-AUTO-ORDERS — «الخطة بتولّد طلبات تلقائي في مواعيدها
// وبتظهر في «طلباتي»».
// التيست بيعمل الفعل: بيولّد من التيك نفسه، وبيدوس مرتين وبيعدّ الطلبات.
//   node test/CLIENT-TRANSPORT-PLAN-AUTO-ORDERS.test.js
// ============================================================================
let fails = 0, pass = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const D = require('../db');
const CP = require('../contractplans');
const inst = CP.create({
  db: D.db,
  now: () => new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
  audit: () => {},
  settings: () => { try { return D.getSettings(); } catch (e) { return {}; } },
  insertOffer: (row, by) => D.insert('offers', row, by),
});
inst.ensure();

const DAY = '2027-01-01';
const PARTY = 'CL-AUTOORD-1';
const countOrders = (id) => D.db.prepare('SELECT * FROM contract_plan_orders WHERE plan_id=?').all(id);
const marker = (id) => { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get('plan_auto_orders_day:' + id); return r && r.v; };

// مقاول لازم للاعتماد — بيتعمل مرة واحدة لو مش موجود
const CR = 'CR-AUTOORD-1';
try {
  if (!D.db.prepare('SELECT 1 AS x FROM parties WHERE code=?').get(CR)) {
    D.db.prepare('INSERT INTO parties (code,name,type) VALUES (?,?,?)').run(CR, 'مقاول اختبار التيك', 'مقاول');
  }
} catch (e) { console.log('party setup: ' + e.message); }

// العدّ كله مقاس على الخطة دي بس — مفيش حذف كامل لأي جدول
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();

// ١) خطة شغالة جوه الجدول الزمني
const plan = inst.create(PARTY, {
  name: 'خطة تلقائية', from_place: 'القاهرة', to_place: 'الإسكندرية',
  cargo: 'أسمنت', truck_type: 'تريلا', total_qty: 5, qty_unit: 'نقلة',
  agreed_price: 1000, start_date: DAY, end_date: DAY,
  contractor: CR, schedule: [{ due_date: DAY, amount: 5000, method: (inst.methods && inst.methods()[0]) || 'كاش' }], entity: { kind: 'غير ذلك', name: 'اختبار التيك' },
  capacity_qty: 5, capacity_unit: 'نقلة', capacity_per: 'يوم',
}, 'tester');
const pid = plan.id;
inst.approve(PARTY, pid, 'staff', 'tester');
inst.start(PARTY, pid, 'tester');
ok(D.db.prepare('SELECT status FROM contract_plans WHERE id=?').get(pid).status === CP.STATUS.ACTIVE, 'الخطة شغالة (ACTIVE) قبل التيك');

// ٢) due() بتشوفها — ده اللي التيك بيقرا منه
ok(inst.due(DAY).some((r) => r.id === pid), 'due() بترجّع الخطة في يومها');

// ٣) التيك بيولّد طلب واحد
const r1 = inst.tick(DAY);
ok(r1.created >= 1 && countOrders(pid).length === 1, 'التيك ولّد طلب واحد للخطة دي', JSON.stringify(r1));
ok(countOrders(pid).length === 1, 'الطلب اتكتب في contract_plan_orders');
const ord1 = countOrders(pid)[0];
ok(ord1 && String(ord1.trip_date) === DAY, 'الطلب محمول على يوم النقلة', ord1 && ord1.trip_date);
ok(ord1 && ord1.state === 'متولد', 'الطلب بحالة «متولد»', ord1 && ord1.state);
ok(ord1 && Number(ord1.price) === 1000, 'السعر من الخطة مش من التيك', ord1 && ord1.price);
ok(marker(pid) === DAY, 'علامة اليوم اتسجلت للخطة في settings', marker(pid));

// ٤) نفس اليوم تاني — مفيش طلب تاني
const r2 = inst.tick(DAY);
ok(r2.created === 0 && countOrders(pid).length === 1, 'التيك التاني في نفس اليوم مابيعملش طلب جديد', JSON.stringify(r2));
ok(countOrders(pid).length === 1, 'عدد الطلبات لسه ١ — idempotent');

// ٥) العلامة اتشالت (إعادة تشغيل السيرفر نفس اليوم) — الحماية التانية بتمنع التكرار
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();
const r3 = inst.tick(DAY);
ok(r3.created === 0 && countOrders(pid).length === 1, 'من غير العلامة كمان مفيش طلب مكرر (الحماية على يوم النقلة)', JSON.stringify(r3));
ok(countOrders(pid).length === 1, 'عدد الطلبات لسه ١ بعد المسح');

// ٦) الخطة الموقوفة مؤقتًا مابتولّدش
D.db.prepare('UPDATE contract_plans SET paused=1 WHERE id=?').run(pid);
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();
D.db.prepare('DELETE FROM contract_plan_orders WHERE plan_id=?').run(pid);
const r4 = inst.tick(DAY);
ok(countOrders(pid).length === 0, 'الخطة الموقوفة مابتولّدش طلب', JSON.stringify(r4));
ok(countOrders(pid).length === 0, 'مفيش صف اتكتب للخطة الموقوفة');

// ٧) الخطة اللي بره الجدول الزمني مابتتاخدش
D.db.prepare('UPDATE contract_plans SET paused=0, start_date=?, end_date=? WHERE id=?').run('2027-03-01', '2027-03-31', pid);
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();
inst.tick(DAY);
ok(countOrders(pid).length === 0, 'خطة مارس مابتولّدش في يناير');

// ٨) الطلب المتولد بيظهر في «طلباتي» — ordersOf اللي الشاشة بتقرا منه
D.db.prepare('UPDATE contract_plans SET start_date=?, end_date=? WHERE id=?').run(DAY, DAY, pid);
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();
inst.tick(DAY);
const shown = inst.ordersOf(pid);
ok(shown.length === 1, 'الشاشة بتشوف الطلب المتولد', shown.length);
ok(shown[0] && shown[0].offer && shown[0].state === 'متولد', 'الطلب اللي في «طلباتي» ليه رقم وحالة متولد', JSON.stringify(shown[0] || {}));

// ٩) التيك مايكسرش لو الخطط فيها خطة بتفشل (السيرفر بيكمل)
const bad = inst.create(PARTY, { name: 'تالفة', from_place: 'أ', to_place: 'ب', cargo: 'رمل', truck_type: 'تريلا', total_qty: 1, qty_unit: 'نقلة', agreed_price: 10, start_date: DAY, end_date: DAY, contractor: CR, schedule: [{ due_date: DAY, amount: 10, method: (inst.methods && inst.methods()[0]) || 'كاش' }], entity: { kind: 'غير ذلك', name: 'اختبار التيك' }, capacity_qty: 1, capacity_unit: 'نقلة', capacity_per: 'يوم' }, 'tester');
inst.approve(PARTY, bad.id, 'staff', 'tester');
inst.start(PARTY, bad.id, 'tester');
D.db.prepare('UPDATE contract_plans SET total_qty=0 WHERE id=?').run(bad.id);
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();
let threw = null;
let r6 = null;
try { r6 = inst.tick(DAY); } catch (e) { threw = e; }
ok(!threw, 'التيك مابيرميش استثناء على خطة فاشلة', threw && threw.message);
ok(r6 && Array.isArray(r6.errors), 'الأخطاء بتتجمّع في التقرير بدل ما توقع التيك');


// ١٠) الكمية اليومية من طاقة الخطة — مش ١ ثابت
D.db.prepare('DELETE FROM contract_plan_orders WHERE plan_id=?').run(pid);
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();
D.db.prepare('UPDATE contract_plans SET capacity_qty=3, total_qty=10, paused=0, start_date=?, end_date=? WHERE id=?').run(DAY, DAY, pid);
const r7 = inst.tick(DAY);
const ords7 = countOrders(pid);
ok(ords7.length === 1, 'طلب واحد للخطة في اليوم', ords7.length);
ok(ords7[0] && Number(ords7[0].qty) === 3, 'الكمية = طاقة الخطة (٣) مش ١', ords7[0] && ords7[0].qty);

// ١١) خطة بتفشل ماتمنعش خطة تانية في نفس اليوم (العلامة لكل خطة)
D.db.prepare("DELETE FROM settings WHERE k LIKE 'plan_auto_orders_day%'").run();
D.db.prepare('DELETE FROM contract_plan_orders WHERE plan_id=?').run(pid);
const p2 = inst.create(PARTY, { name: 'خطة تانية', from_place: 'أ', to_place: 'ب', cargo: 'رمل', truck_type: 'تريلا', total_qty: 4, qty_unit: 'نقلة', agreed_price: 500, start_date: DAY, end_date: DAY, contractor: CR, schedule: [{ due_date: DAY, amount: 2000, method: (inst.methods && inst.methods()[0]) || 'كاش' }], entity: { kind: 'غير ذلك', name: 'اختبار' }, capacity_qty: 2, capacity_unit: 'نقلة', capacity_per: 'يوم' }, 'tester');
inst.approve(PARTY, p2.id, 'staff', 'tester'); inst.start(PARTY, p2.id, 'tester');
// الخطة الأولى بتفشل فعلًا: عليها حقول معدّلة مستنية اعتماد ⇒ generate بيرمي 409
D.db.prepare("UPDATE contract_plans SET pending_approval='[\"notes\"]' WHERE id=?").run(pid);
const r8 = inst.tick(DAY);
ok(countOrders(p2.id).length === 1, 'الخطة السليمة ولّدت رغم فشل التانية', countOrders(p2.id).length);
ok(r8.errors.length >= 1, 'فشل الخطة التانية متسجل في التقرير', JSON.stringify(r8.errors).slice(0, 80));
ok(marker(p2.id) === DAY, 'علامة اليوم اتسجلت للخطة السليمة بس', marker(p2.id));
ok(marker(pid) !== DAY, 'الخطة اللي فشلت ماخدتش علامة اليوم');

console.log('\nPASS ' + pass + (fails ? ' · FAIL ' + fails : ''));
process.exit(fails ? 1 : 0);
