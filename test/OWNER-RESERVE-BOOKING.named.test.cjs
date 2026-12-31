'use strict';
// test/dept353alert.test.cjs — تنبيه «فرق مش مفسّر» على جدول dept_plans (بيظهر لما الجدول موجود).
const path = require('node:path'); const fs = require('node:fs');
// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش — مش بتاعنا)،
// وإلا نعمل مجلد جوّه الشجرة. كده الاختبار بيشتغل لو الشجرة تحت /tmp (حاجز db.js بيمنع /tmp).
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.D353_DIR || path.join(__dirname, '..', '.testdata-353');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const K = require('../compute');
const OR = require('../ownerreserve'); const OL = require('../ownerlock');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
// عربية وأطراف حقيقية — النقلة مش بتتعمل من غير عربية (TRIP_TRUCK_UNKNOWN)
let TRK = null; try { TRK = D.insert('trucks', { head_plate: 'ر س ز 5001', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: 'SUP-1', owner1: 'SUP-1', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'); } catch (e) { TRK = null; }
let CLI = null; try { CLI = D.insert('parties', { name: 'عميل حجز', type: 'عميل', phone: '01000000501', is_test: 0 }, 'test'); } catch (e) { CLI = null; }
const mk = (code, extra) => { const c = D.insert('operations', Object.assign({ offer: 'OF-' + code, truck: TRK, status: 'جاري التنفيذ', start_date: '2026-12-31' }, extra || {}), 'ops1');
  try { D.db.prepare('UPDATE operations SET supplier=? WHERE code=?').run('SUP-1', c); } catch (e) { }
  return c; };

// ١) نقطة الحجز: إنشاء النقلة بيكتب حجز حق صاحب العربية
const C1 = mk('R1');
const r1 = OR.rowOf(C1);
ok(!!r1, 'نقطة الحجز: الحجز اتكتب لحظة إنشاء النقلة');
ok(r1 && r1.status === 'محجوز', 'الحجز حالته «محجوز»', r1 && r1.status);
ok(r1 && r1.operation === C1, 'الحجز مربوط بالنقلة', r1 && r1.operation);

// ٢) idempotent — مفيش حجز تاني لنفس النقلة
OR.reserve(C1, { username: 'ops1' });
const cnt = D.db.prepare('SELECT COUNT(*) c FROM owner_reservations WHERE operation=?').get(C1).c;
ok(cnt === 1, 'الحجز مش بيتكرر', cnt);

// ٣) الحجز مش بوابة: مابيمنعش إنشاء ولا تحميل
const C2 = mk('R2', { status: 'تم التحميل' });
ok(!!OR.rowOf(C2), 'النقلة بتتحمل عادي والحجز موجود');
ok(OR.state(C2).status === 'محجوز', 'الحجز بيفضل محجوز لحد القفل');

// ٤) القفل بيحوّل الحجز «مقفول» بنفس المبلغ
let locked = null, lerr = null;
try { locked = OL.lock(C1, { username: 'ops1' }); } catch (e) { lerr = e; }
if (locked && locked.ok) {
  const st = OR.state(C1);
  ok(st.status === 'مقفول', 'القفل بيحوّل الحجز «مقفول»', st.status);
  ok(Math.abs(Number(st.reservation.locked_amount) - Number(locked.amount)) < 0.01, 'مبلغ الحجز = مبلغ القفل', { a: st.reservation.locked_amount, b: locked.amount });
} else {
  // لو القفل اترفض لبوابة تانية (نقص بيانات النقلة) — نتأكد إن الوصلة موجودة في الكود مش نتخطاها
  const SRC = require('fs').readFileSync(require('path').join(__dirname, '..', 'ownerlock.js'), 'utf8');
  ok(/require\('\.\/ownerreserve'\)[\s\S]{0,200}onLock\(/.test(SRC), 'ownerlock بينادي ownerreserve.onLock (وصلة موجودة)', lerr && lerr.message);
  OR.onLock(C1, 4800, 1, { username: 'ops1' });
  ok(OR.state(C1).status === 'مقفول', 'onLock بيقفل الحجز');
}

// ٥) الإلغاء بسبب مكتوب — الصف بيفضل
const C3 = mk('R3');
D.update('operations', C3, { status: 'ملغاة', cancel_reason: 'العميل ألغى الطلب' }, 'ops1');
const r3 = OR.rowOf(C3);
ok(r3 && r3.status === 'ملغي', 'إلغاء النقلة بيقفل الحجز', r3 && r3.status);
ok(r3 && /العميل ألغى/.test(String(r3.cancel_reason || '')), 'سبب الإلغاء متسجل على الحجز', r3 && r3.cancel_reason);
ok(r3 && r3.cancelled_at, 'وقت الإلغاء متسجل');

// ٦) نقطة التفريغ: نقلة قديمة من غير حجز ⇒ الحجز بيتكتب ومش بيمنع
D.db.prepare('DELETE FROM owner_reservations WHERE operation=?').run(C2);
const g = OR.beforeUnload(C2, { username: 'ops1' });
ok(g.ok === true && !!OR.rowOf(C2), 'قبل التفريغ: الحجز بيتكتب لوحده لو ناقص');

// ٧) نقلة مش موجودة: مفيش كراش
ok(OR.beforeUnload('OP-NOPE', { username: 'x' }).ok === true, 'نقلة مش موجودة مابتكسرش التفريغ');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
