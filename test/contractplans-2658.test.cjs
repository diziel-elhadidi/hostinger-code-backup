'use strict';
// بند 2658 — اعتماد خطة النقل: مسودة ← معتمدة ← شغالة.
//   الاعتماد قرار ديزل (ستاف) مش العميل، وبيتم على المسودة الكاملة بس
//   (مقاول + جدول سداد مجموعه = قيمة الخطة + جدول زمني). التشغيل على المعتمدة بس.
//   node test/contractplans-2658.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create } = require('../contractplans.js');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); }
};
const throws = (fn, name, status) => {
  try { fn(); fail++; console.log('✗ ' + name + ' — مفيش رفض'); }
  catch (e) {
    if (status && e.status !== status) { fail++; console.log('✗ ' + name + ' — رفض بكود ' + e.status + ' مش ' + status + ': ' + e.message); return; }
    pass++; console.log('✓ ' + name + ' (' + e.message + ')');
  }
};

function boot(today) {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, name_ar TEXT, active INTEGER DEFAULT 1)");
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('K1','عميل باطن','مقاول الصحراء')");
  const audited = [];
  const clock = { t: (today || '2026-12-28') + 'T09:00:00.000Z' };
  const cp = create({
    db,
    now: () => clock.t,
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => ({ payment_methods: ['نقدي', 'تحويل بنكي', 'إنستاباي', 'شيك'] }),
  });
  cp.ensure();
  return { db, cp, audited, clock };
}

const base = {
  name: 'نقل رمل — ٥٠ نقلة', entity_kind: 'مصنع', entity_name: 'مصنع النيل', from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 50, qty_unit: 'نقلة', agreed_price: 4200,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [
    { due_date: '2027-01-15', amount: 84000, method: 'تحويل بنكي' },
    { due_date: '2027-02-15', amount: 84000, method: 'شيك' },
    { due_date: '2027-03-15', amount: 42000, method: 'نقدي' },
  ],
};

// 1) المسار السليم: مسودة → معتمدة (ستاف) → شغالة
{
  const { cp, audited } = boot();
  const p = cp.create('C1', base, 'client1');
  ok(p.status === 'مسودة', 'الخطة بتبدأ مسودة', p.status);

  const a = cp.approve('C1', p.id, 'staff', 'ops1');
  ok(a.status === 'معتمدة', 'الستاف بيعتمد الخطة', a.status);
  ok(!!a.approved_at && a.approved_by === 'ops1', 'مين اعتمد ووقت الاعتماد متسجلين');
  ok(audited.some((x) => x.action === 'contract_plan_approve'), 'الاعتماد اتسجل في التدقيق');

  const s = cp.start('C1', p.id, 'ops1');
  ok(s.status === 'شغالة', 'المعتمدة بتشتغل', s.status);
  ok(!!s.started_at, 'وقت التشغيل متسجل');
  ok(cp.list('C1', { status: 'شغالة' }).length === 1, 'فلتر الحالة بيرجّع الخطة الشغالة');
  ok(cp.list('C1', { status: 'مسودة' }).length === 0, 'الفلتر على المسودة مش بيرجّعها بعد الاعتماد');
}

// 2) العميل مايعتمدش
{
  const { cp } = boot();
  const p = cp.create('C1', base, 'client1');
  throws(() => cp.approve('C1', p.id, 'client', 'client1'), 'العميل مايعتمدش خطته', 403);
  ok(cp.rowOf('C1', p.id).status === 'مسودة', 'الحالة مااتغيرتش بعد محاولة العميل');
  ok(cp.approve('C1', p.id, 'staff', 'ops1').status === 'معتمدة', 'الستاف لسه قادر يعتمد بعدها');
}

// 3) ترتيب الحالات مقفول
{
  const { cp } = boot();
  const p = cp.create('C1', base, 'client1');
  throws(() => cp.start('C1', p.id, 'ops1'), 'التشغيل من مسودة مرفوض', 409);
  cp.approve('C1', p.id, 'staff', 'ops1');
  throws(() => cp.approve('C1', p.id, 'staff', 'ops1'), 'اعتماد معتمدة تاني مرفوض', 409);
  cp.start('C1', p.id, 'ops1');
  throws(() => cp.start('C1', p.id, 'ops1'), 'تشغيل شغالة تاني مرفوض', 409);
  throws(() => cp.approve('C1', p.id, 'staff', 'ops1'), 'اعتماد خطة شغالة مرفوض', 409);
}

// 4) الاعتماد محتاج خطة كاملة
{
  const { cp } = boot();
  const noSch = cp.create('C1', Object.assign({}, base, { schedule: undefined }), 'client1');
  throws(() => cp.approve('C1', noSch.id, 'staff', 'ops1'), 'مسودة من غير جدول سداد ما تتعتمدش', 400);

  const noCon = cp.create('C1', Object.assign({}, base, { contractor: undefined }), 'client1');
  throws(() => cp.approve('C1', noCon.id, 'staff', 'ops1'), 'مسودة من غير مقاول ما تتعتمدش', 400);

  const noDates = cp.create('C1', Object.assign({}, base, { start_date: undefined, end_date: undefined }), 'client1');
  throws(() => cp.approve('C1', noDates.id, 'staff', 'ops1'), 'مسودة من غير جدول زمني ما تتعتمدش', 400);
}

// 5) خطة انتهى وقتها ما تبدأش
{
  const { cp } = boot('2027-04-05');
  const p = cp.create('C1', base, 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  throws(() => cp.start('C1', p.id, 'ops1'), 'خطة نهايتها عدّت ما تبدأش', 400);
  ok(cp.rowOf('C1', p.id).status === 'معتمدة', 'الحالة فضلت معتمدة بعد الرفض');
}

// 6) خطة طرف تاني ما تتعتمدش ولا تتشغّلش من طرف تاني
{
  const { cp } = boot();
  const p = cp.create('C1', base, 'client1');
  throws(() => cp.approve('K1', p.id, 'staff', 'ops1'), 'اعتماد خطة طرف تاني مرفوض (مش موجودة عنده)', 404);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
