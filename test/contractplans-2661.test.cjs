'use strict';
// بند 2661 — مطابقة السداد الفعلي بجدول السداد.
//   السداد بيتوزّع على مواعيد الجدول بالترتيب، وكل تخصيص بيتسجل بعلم تأخير وعلم اختلاف
//   طريقة، والزيادة بتتسجل غير مطابقة. reconcile بيعرض المتسدد والمتبقي والمتأخر.
//   node test/contractplans-2661.test.cjs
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
    insertOffer: () => 'OF-0001',
    guard: () => {},
  });
  cp.ensure();
  return { db, cp, audited, clock };
}

const base = {
  name: 'نقل رمل', entity_kind: 'مصنع', entity_name: 'مصنع النيل', from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 50, qty_unit: 'نقلة', agreed_price: 4200,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [
    { due_date: '2027-01-15', amount: 84000, method: 'تحويل بنكي' },
    { due_date: '2027-02-15', amount: 84000, method: 'شيك' },
    { due_date: '2027-03-15', amount: 42000, method: 'نقدي' },
  ],
};

function active(cp, extra) {
  const p = cp.create('C1', Object.assign({}, base, extra || {}), 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  return cp.start('C1', p.id, 'ops1');
}

// 1) سداد مطابق بالظبط للموعد الأول
{
  const { cp, audited } = boot();
  const p = active(cp);
  const r = cp.pay('C1', p.id, { amount: 84000, method: 'تحويل بنكي', paid_on: '2027-01-10' }, 'acc1');
  ok(r.paid === 84000 && r.unmatched === 0 && r.over === false, 'السداد اتطابق كله', r.paid + '/' + r.unmatched);
  ok(r.allocations.length === 1 && r.allocations[0].seq === 1, 'التخصيص على أول موعد');
  ok(r.allocations[0].late === false && r.allocations[0].method_mismatch === false, 'مفيش تأخير ولا اختلاف طريقة');
  ok(r.schedule[0].state === 'مدفوع', 'الموعد الأول بقى مدفوع', r.schedule[0].state);
  ok(r.paid_total === 84000 && r.outstanding === 126000, 'المتسدد ٨٤ ألف والمتبقي ١٢٦ ألف', r.paid_total + '/' + r.outstanding);
  ok(audited.some((x) => x.action === 'contract_plan_pay'), 'السداد اتسجل في التدقيق');
}

// 2) سداد جزئي — بيخصم من أول موعد ويفضل جزئي
{
  const { cp } = boot();
  const p = active(cp);
  const r = cp.pay('C1', p.id, { amount: 40000, method: 'تحويل بنكي', paid_on: '2027-01-10' }, 'acc1');
  ok(r.allocations[0].amount === 40000 && r.allocations.length === 1, 'التخصيص ٤٠ ألف على موعد واحد');
  ok(r.schedule[0].state === 'جزئي' && r.schedule[0].paid === 40000, 'الموعد جزئي بـ٤٠ ألف', r.schedule[0].state);
  ok(r.outstanding === 170000, 'المتبقي ١٧٠ ألف', String(r.outstanding));
}

// 3) سداد أكبر من الموعد بيكمل على اللي بعده
{
  const { cp } = boot();
  const p = active(cp);
  const r = cp.pay('C1', p.id, { amount: 100000, method: 'تحويل بنكي', paid_on: '2027-01-10' }, 'acc1');
  ok(r.allocations.length === 2, 'التوزيع على موعدين', String(r.allocations.length));
  ok(r.allocations[0].amount === 84000 && r.allocations[1].amount === 16000, '٨٤ ألف على الأول و١٦ ألف على التاني');
  ok(r.schedule[0].state === 'مدفوع' && r.schedule[1].state === 'جزئي', 'حالات المواعيد بعد التوزيع');
}

// 4) زيادة عن إجمالي الجدول بتتسجل غير مطابقة
{
  const { cp } = boot();
  const p = active(cp);
  const r = cp.pay('C1', p.id, { amount: 220000, method: 'تحويل بنكي', paid_on: '2027-01-10' }, 'acc1');
  ok(r.over === true && r.unmatched === 10000, 'الزيادة ١٠ آلاف غير مطابقة', String(r.unmatched));
  ok(r.paid_total === 210000 && r.outstanding === 0, 'الجدول اتسدد كله والمتبقي صفر');
  const rec = cp.reconcile('C1', p.id);
  ok(rec.unmatched === 10000 && rec.over === true, 'المطابقة بتبان فيها الزيادة');
}

// 5) اختلاف طريقة السداد والتأخير بيتسجلوا كأعلام (مش رفض)
{
  const { cp } = boot();
  const p = active(cp);
  const r = cp.pay('C1', p.id, { amount: 84000, method: 'نقدي', paid_on: '2027-01-20' }, 'acc1');
  ok(r.paid === 84000, 'السداد مقبول رغم اختلاف الطريقة');
  ok(r.method_mismatch === true, 'اختلاف الطريقة متسجل');
  ok(r.late === true, 'التأخير عن موعد ١٥ يناير متسجل');
  ok(r.schedule[0].state === 'مدفوع', 'الموعد مدفوع مع إنه كان متأخر');
}

// 6) المتأخر بيظهر من غير سداد
{
  const { cp } = boot('2027-02-20');
  const p = active(cp);
  const rec = cp.reconcile('C1', p.id);
  ok(rec.late.length === 2, 'موعدين فاتوا من غير سداد', JSON.stringify(rec.late));
  ok(rec.paid.length === 0 && rec.outstanding === 210000, 'مفيش مدفوع والمتبقي كامل');
}

// 7) السداد الغلط مرفوض
{
  const { cp } = boot();
  const p = active(cp);
  throws(() => cp.pay('C1', p.id, { amount: 0, method: 'نقدي' }, 'acc1'), 'مبلغ صفر مرفوض', 400);
  throws(() => cp.pay('C1', p.id, { amount: -5, method: 'نقدي' }, 'acc1'), 'مبلغ سالب مرفوض', 400);
  throws(() => cp.pay('C1', p.id, { amount: 1000 }, 'acc1'), 'سداد من غير طريقة مرفوض', 400);
  throws(() => cp.pay('C1', p.id, { amount: 1000, method: 'شيك بنكي' }, 'acc1'), 'طريقة مش من القايمة مرفوضة', 400);
  throws(() => cp.pay('C1', p.id, { amount: 1000, method: 'نقدي', paid_on: '20-02-2027' }, 'acc1'), 'تاريخ سداد غلط مرفوض', 400);
  throws(() => cp.pay('K1', p.id, { amount: 1000, method: 'نقدي' }, 'acc1'), 'سداد على خطة طرف تاني مرفوض', 404);
}

// 8) الخطة الملغاة ما بتاخدش سداد
{
  const { db, cp } = boot();
  const p = active(cp);
  db.prepare("UPDATE contract_plans SET status='ملغاة' WHERE id=?").run(p.id);
  throws(() => cp.pay('C1', p.id, { amount: 1000, method: 'نقدي' }, 'acc1'), 'سداد على خطة ملغاة مرفوض', 409);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
