'use strict';
// بند 2662 — تعديل خطة النقل بإصدار جديد مع حفظ القديم.
//   أي تعديل بيعمل لقطة كاملة للإصدار الحالي (خطة + جدول سداد + طلبات) قبل التغيير،
//   ويرفع الإصدار، ويرجّع الخطة مسودة تستنى اعتماد تاني. الطلبات القديمة بتفضل بإصدارها.
//   node test/contractplans-2662.test.cjs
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

function boot() {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, name_ar TEXT, active INTEGER DEFAULT 1)");
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('K1','عميل باطن','مقاول الصحراء'),('K3','عميل باطن','مقاول الدلتا')");
  const audited = [];
  let seq = 0;
  const clock = { t: '2026-12-28T09:00:00.000Z' };
  const cp = create({
    db,
    now: () => clock.t,
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => ({ payment_methods: ['نقدي', 'تحويل بنكي', 'إنستاباي', 'شيك'] }),
    insertOffer: () => { seq += 1; return 'OF-' + String(seq).padStart(4, '0'); },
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
  schedule: [{ due_date: '2027-01-15', amount: 210000, method: 'تحويل بنكي' }],
};

function active(cp, extra) {
  const p = cp.create('C1', Object.assign({}, base, extra || {}), 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  return cp.start('C1', p.id, 'ops1');
}

// 1) تعديل معتمدة: إصدار جديد + لقطة القديم + رجوع للمسودة
{
  const { cp, audited } = boot();
  const p = active(cp);
  const v2 = cp.revise('C1', p.id, { total_qty: 60, schedule: [{ due_date: '2027-01-15', amount: 252000, method: 'تحويل بنكي' }] }, 'زيادة الكمية ١٠ نقلات بطلب العميل', 'ops1');
  ok(v2.version === 2, 'الإصدار بقى ٢', String(v2.version));
  ok(v2.total_qty === 60 && v2.total_value === 252000, 'الكمية والقيمة الجديدة محفوظين', v2.total_qty + '/' + v2.total_value);
  // قرار محمد ٢٠٢٦-١٢-٢٨: الاعتماد مرة واحدة — الخطة بتفضل معتمدة، واللي بيتقفل هو التوليد
  // لحد اعتماد الحقل اللي اتغير بس (هنا الكمية).
  ok(v2.status === 'شغالة', 'الخطة فضلت شغالة — مش رجعت مسودة', v2.status);
  ok(!!v2.approved_at, 'اعتماد الخطة مااتشالش');
  ok(JSON.stringify(v2.pending_approval) === JSON.stringify(['total_qty']), 'الكمية هي الحقل المستني اعتماد', JSON.stringify(v2.pending_approval));
  const vs = cp.versionsOf('C1', p.id);
  ok(vs.length === 1 && vs[0].version === 1, 'الإصدار القديم اتحفظ بلقطة', String(vs.length));
  ok(vs[0].snapshot.plan.total_qty === 50 && vs[0].snapshot.plan.agreed_price === 4200, 'اللقطة فيها كمية وسعر الإصدار القديم');
  ok(vs[0].snapshot.schedule.length === 1 && vs[0].snapshot.schedule[0].amount === 210000, 'اللقطة فيها جدول سداد الإصدار القديم');
  ok(vs[0].reason.includes('زيادة الكمية'), 'سبب التعديل محفوظ مع اللقطة');
  ok(audited.some((x) => x.action === 'contract_plan_revise'), 'التعديل اتسجل في التدقيق');
}

// 2) الخطة المعدلة ما تولّدش قبل اعتماد تاني
{
  const { cp } = boot();
  const p = active(cp);
  const v2 = cp.revise('C1', p.id, { agreed_price: 4500, schedule: [{ due_date: '2027-01-15', amount: 225000, method: 'تحويل بنكي' }] }, 'سعر جديد بعد مراجعة السوق', 'ops1');
  throws(() => cp.generate('C1', v2.id, { count: 1, date: '2027-02-01' }, 'ops1'), 'توليد من إصدار معدل قبل اعتماد الحقل مرفوض', 409);
  ok(JSON.stringify(v2.pending_approval) === JSON.stringify(['agreed_price']), 'السعر هو الحقل المستني اعتماد', JSON.stringify(v2.pending_approval));
  throws(() => cp.approveFields('C1', v2.id, ['total_qty'], 'client1', 'client1'), 'العميل مايعتمدش التعديل', 403);
  throws(() => cp.approveFields('C1', v2.id, ['cargo'], 'staff', 'ops1'), 'حقل مش مستني اعتماد مرفوض', 400);
  const ap = cp.approveFields('C1', v2.id, ['agreed_price'], 'staff', 'ops1');
  ok(ap.pending_approval.length === 0, 'بعد الاعتماد مفيش حقل مستني', JSON.stringify(ap.pending_approval));
  ok(ap.status === 'شغالة', 'الخطة لسه شغالة — مفيش اعتماد من أول وجديد', ap.status);
  const g = cp.generate('C1', v2.id, { count: 1, date: '2027-02-01' }, 'ops1');
  ok(g.orders[0].price === 4500, 'بعد اعتماد الفرق التوليد بالسعر الجديد', String(g.orders[0].price));
  throws(() => cp.approveFields('C1', v2.id, [], 'staff', 'ops1'), 'مفيش حقل مستني — اعتماد تاني مرفوض', 409);
}

// 3) الطلبات القديمة بتفضل بإصدارها
{
  const { cp } = boot();
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');
  cp.revise('C1', p.id, { total_qty: 55, schedule: [{ due_date: '2027-01-15', amount: 231000, method: 'تحويل بنكي' }] }, 'زيادة طفيفة بعد طلب إضافي', 'ops1');
  const orders = cp.ordersOf(p.id);
  ok(orders.length === 2 && orders.every((o) => o.version === 1), 'الطلبات القديمة على الإصدار ١', JSON.stringify(orders.map((o) => o.version)));
  ok(orders.every((o) => o.price === 4200), 'سعر الطلبات القديمة مااتغيرش', JSON.stringify(orders.map((o) => o.price)));
}

// 4) الكمية ما تنزلش تحت اللي اتولّد
{
  const { cp } = boot();
  const p = active(cp);
  cp.generate('C1', p.id, { count: 5, date: '2027-02-01' }, 'ops1');
  throws(() => cp.revise('C1', p.id, { total_qty: 3, schedule: [{ due_date: '2027-01-15', amount: 12600, method: 'تحويل بنكي' }] }, 'تقليل الكمية لأي سبب', 'ops1'),
    'تقليل الكمية تحت المتولد مرفوض', 400);
}

// 5) التعديل محتاج سبب وجدول مطابق
{
  const { cp } = boot();
  const p = active(cp);
  throws(() => cp.revise('C1', p.id, { total_qty: 60 }, 'قصير', 'ops1'), 'سبب قصير مرفوض', 400);
  throws(() => cp.revise('C1', p.id, {}, 'سبب طويل كفاية', 'ops1'), 'تعديل من غير تغيير مرفوض', 400);
  throws(() => cp.revise('C1', p.id, { total_qty: 60 }, 'زيادة من غير جدول مطابق', 'ops1'),
    'تغيير الكمية من غير جدول سداد مطابق مرفوض', 400);
  ok(cp.rowOf('C1', p.id).version === 1, 'الرفض مايعملش إصدار');
}

// 6) تغيير المقاول والجدول الزمني، وأكتر من إصدار
{
  const { cp } = boot();
  const p = active(cp);
  cp.revise('C1', p.id, { contractor: 'K3' }, 'نقل التعاقد لمقاول الدلتا', 'ops1');
  const v3 = cp.revise('C1', p.id, { end_date: '2027-04-30' }, 'تمديد الشهر الأخير باتفاق الطرفين', 'ops1');
  ok(v3.version === 3 && v3.contractor === 'K3', 'الإصدار ٣ بمقاول جديد', v3.version + '/' + v3.contractor);
  ok(v3.end_date === '2027-04-30', 'النهاية الجديدة محفوظة');
  ok(cp.versionsOf('C1', p.id).length === 2, 'إصدارين محفوظين في التاريخ', String(cp.versionsOf('C1', p.id).length));
  throws(() => cp.revise('C1', p.id, { contractor: 'K9' }, 'مقاول مش موجود أصلاً', 'ops1'), 'مقاول غير موجود مرفوض', 400);
  throws(() => cp.revise('C1', p.id, { contractor: 'C1' }, 'العميل نفسه مقاول', 'ops1'), 'العميل نفسه مقاول مرفوض', 400);
}

// 6) تعديل مبيلمسش كمية/سعر/مدى: الإصدار بيفضل معتمد وبيتولّد منه على طول
{
  const { cp } = boot();
  const p = active(cp);
  const v2 = cp.revise('C1', p.id, { cargo: 'رمل مغسول', notes: 'تعديل وصف البضاعة' }, 'تصحيح وصف البضاعة بالاتفاق', 'ops1');
  ok(v2.version === 2, 'الإصدار بقى ٢', String(v2.version));
  ok(v2.pending_approval.length === 0, 'مفيش حقل مستني اعتماد', JSON.stringify(v2.pending_approval));
  ok(v2.status === 'شغالة', 'الخطة لسه شغالة', v2.status);
  const g = cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1');
  ok(g.ok && g.orders.length === 1, 'التوليد بيمشي على طول من غير اعتماد جديد');
  ok(g.version === 2, 'الطلب اتولد على الإصدار ٢', String(g.version));
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
