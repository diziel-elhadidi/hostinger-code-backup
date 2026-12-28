'use strict';
// بند 2657 — كيان خطة النقل المتعاقد عليها (الكمية الإجمالية · نوع العربية · المقاول ·
// مواعيد السداد وطرقها · الجدول الزمني).
// التيست بيشتغل من غير سيرفر ومن غير قاعدة خارجية (node:sqlite في الميموري).
//   node test/contractplans-2657.test.cjs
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
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('K1','عميل باطن','مقاول الصحراء'),('K2','','مقاول بلا نوع')");
  const audited = [];
  const clock = { t: '2026-12-28T09:00:00.000Z' };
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
  name: 'نقل رمل — ٥٠ نقلة',
  entity_kind: 'مصنع', entity_name: 'مصنع النيل',
  from_place: 'الصالحية الجديدة',
  to_place: 'العاشر من رمضان',
  cargo: 'رمل',
  truck_type: 'تريلا فرش',
  contractor: 'K1',
  total_qty: 50,
  qty_unit: 'نقلة',
  agreed_price: 4200,
  start_date: '2027-01-01',
  end_date: '2027-03-31',
  schedule: [
    { due_date: '2027-01-15', amount: 84000, method: 'تحويل بنكي' },
    { due_date: '2027-02-15', amount: 84000, method: 'شيك' },
    { due_date: '2027-03-15', amount: 42000, method: 'نقدي' },
  ],
};

// 1) الخطة الكاملة بتتحفظ بكيانها الكامل
{
  const { cp, audited } = boot();
  const p = cp.create('C1', base, 'client1');
  ok(!!p && p.id > 0, 'الخطة بتتعمل وبترجع بمعرّف');
  ok(p.status === 'مسودة', 'الحالة الابتدائية مسودة', p.status);
  ok(p.version === 1, 'الإصدار الأول = 1', String(p.version));
  ok(p.total_qty === 50 && p.qty_unit === 'نقلة', 'الكمية الإجمالية ووحدتها محفوظين');
  ok(p.truck_type === 'تريلا فرش', 'نوع العربية محفوظ');
  ok(p.contractor === 'K1', 'المقاول مربوط');
  ok(p.start_date === '2027-01-01' && p.end_date === '2027-03-31', 'الجدول الزمني محفوظ');
  ok(p.total_value === 210000, 'قيمة الخطة = الكمية × السعر المتفق', String(p.total_value));
  ok(p.schedule.length === 3, 'جدول السداد اتخزن بثلاث مواعيد', String(p.schedule.length));
  ok(p.schedule[0].seq === 1 && p.schedule[0].amount === 84000, 'أول موعد سداد بترتيبه ومبلغه');
  ok(p.schedule.every((s) => s.paid === 0), 'مفيش سداد مدفوع في البداية');
  ok(p.paid_total === 0, 'إجمالي المدفوع صفر');
  ok(audited.some((a) => a.action === 'contract_plan_create'), 'الإنشاء اتسجل في التدقيق');
}

// 2) الحقول الإلزامية والرفض
{
  const { cp } = boot();
  throws(() => cp.create('C1', Object.assign({}, base, { truck_type: '' }), 'x'), 'نوع العربية مطلوب', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { total_qty: 0 }), 'x'), 'كمية صفر مرفوضة', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { total_qty: -5 }), 'x'), 'كمية سالبة مرفوضة', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { agreed_price: 0 }), 'x'), 'سعر صفر مرفوض', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { qty_unit: 'كيلو' }), 'x'), 'وحدة كمية غريبة مرفوضة', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { from_place: 'العاشر من رمضان' }), 'x'), 'نفس المكان تحميل وتفريغ مرفوض', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { end_date: '2026-12-01' }), 'x'), 'نهاية قبل البداية مرفوضة', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { contractor: 'K9' }), 'x'), 'مقاول مش موجود مرفوض', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { contractor: 'K2' }), 'x'), 'مقاول نوعه فاضي مرفوض', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { contractor: 'C1' }), 'x'), 'العميل نفسه مقاول مرفوض', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { schedule: [{ due_date: '2027-01-15', amount: 1000, method: 'نقدي' }] }), 'x'),
    'جدول سداد مجموعه مش مطابق لقيمة الخطة مرفوض', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { schedule: [{ due_date: '2027-01-15', amount: 210000, method: 'شيك بنكي' }] }), 'x'),
    'طريقة سداد مش من القايمة مرفوضة', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { schedule: [{ due_date: '15-01-2027', amount: 210000, method: 'نقدي' }] }), 'x'),
    'تاريخ سداد بصيغة غلط مرفوض', 400);
}

// 3) جدول السداد بيترتب بالتاريخ، والخطة مش بتتشاف من طرف تاني
{
  const { cp } = boot();
  const p = cp.create('C1', Object.assign({}, base, {
    schedule: [
      { due_date: '2027-03-15', amount: 42000, method: 'نقدي' },
      { due_date: '2027-01-15', amount: 84000, method: 'تحويل بنكي' },
      { due_date: '2027-02-15', amount: 84000, method: 'شيك' },
    ],
  }), 'client1');
  ok(p.schedule.map((s) => s.due_date).join(',') === '2027-01-15,2027-02-15,2027-03-15', 'الجدول اتخزن مرتب بالتاريخ', p.schedule.map((s) => s.due_date).join(','));
  ok(cp.list('C1').length === 1, 'الخطة ظاهرة لصاحبها');
  ok(cp.list('K1').length === 0, 'الخطة مش ظاهرة لطرف تاني');
  ok(cp.rowOf('K1', p.id) === null, 'طرف تاني مايقراش الخطة بمعرّفها');
}

// 4) الخطة من غير جدول سداد تتحفظ مسودة (الاعتماد هو اللي هيطلب الجدول — بند 2658)
{
  const { cp } = boot();
  const p = cp.create('C1', Object.assign({}, base, { schedule: undefined }), 'client1');
  ok(p.status === 'مسودة' && p.schedule.length === 0, 'مسودة من غير جدول سداد مسموحة');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
