// ITEM: PLAN-CAPACITY-LIMIT
'use strict';
// بند «طاقة تشغيل للخطة» — قرار محمد ٢٠٢٦-١٢-٢٨: الوحدة نقلة · المدة يوم · التعدي رفض (٤٠٩).
//   البوابة على generate() **مقفولة افتراضيًا** (plan_capacity_gate) لحد ما الدفعات تخلص —
//   والدالة capacityOf شغالة دايمًا للعرض (قايمة «المستخدم/المتبقي») من غير ما تمنع حاجة.
//   node test/contractplans-capacity.test.cjs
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

function boot(settings) {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, name_ar TEXT, active INTEGER DEFAULT 1)");
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('K1','عميل باطن','مقاول الصحراء')");
  const audited = [], offers = [];
  let seq = 0;
  const cp = create({
    db,
    now: () => '2026-12-28T09:00:00.000Z',
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => Object.assign({ payment_methods: ['نقدي', 'تحويل بنكي', 'شيك'] }, settings || {}),
    insertOffer: (row) => { offers.push(row); seq += 1; return 'OF-' + seq; },
    guard: () => {},
  });
  cp.ensure();
  return { db, cp, audited, offers };
}

const base = {
  name: 'نقل رمل', entity_kind: 'مصنع', entity_name: 'مصنع النيل',
  from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 20, qty_unit: 'نقلة', agreed_price: 4000,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [{ due_date: '2027-01-15', amount: 80000, method: 'تحويل بنكي' }],
};
function active(cp, extra) {
  const p = cp.create('C1', Object.assign({}, base, extra || {}), 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  return cp.start('C1', p.id, 'ops1');
}

// ١) البوابة مقفولة افتراضيًا — التعدي بيمر عادي
{
  const { cp, offers } = boot({ plan_capacity_gate: 'off' });
  const p = active(cp, { capacity_qty: 2, capacity_unit: 'نقلة', capacity_per: 'يوم' });
  cp.generate('C1', p.id, { count: 3, date: '2027-02-01' }, 'ops1');
  ok(offers.length === 3, 'البوابة مقفولة: ٣ نقلات عدّوا السقف (٢) عادي', String(offers.length));
  const cap = cp.capacityOf(p.id, '2027-02-01');
  ok(cap.limit === 2 && cap.used === 3 && cap.over === true, 'الحساب بيقول تعدّت السقف', JSON.stringify(cap));
  ok(cap.remaining === -1, 'المتبقي سالب = تعدّي', String(cap.remaining));
}

// ٢) البوابة مفتوحة — التعدي مرفوض ٤٠٩
{
  const { cp, offers } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp, { capacity_qty: 2, capacity_unit: 'نقلة', capacity_per: 'يوم' });
  cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');
  ok(offers.length === 2, 'لحد السقف بالظبط مسموح', String(offers.length));
  throws(() => cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1'), 'نقلة زيادة في نفس اليوم مرفوضة', 409);
  ok(offers.length === 2, 'مفيش طلب اتولد من المحاولة المرفوضة');
  // نفس الخطة في يوم تاني — السقف بيتحسب على اليوم
  const g = cp.generate('C1', p.id, { count: 2, date: '2027-02-02' }, 'ops1');
  ok(g.ok && offers.length === 4, 'يوم تاني بسقفه هو', String(offers.length));
}

// ٣) طلب أكبر من السقف نفسه — رفض
{
  const { cp } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp, { capacity_qty: 2, capacity_unit: 'نقلة', capacity_per: 'يوم' });
  throws(() => cp.generate('C1', p.id, { count: 5, date: '2027-02-01' }, 'ops1'), 'طلب أكبر من السقف مرفوض', 409);
}

// ٤) خطة من غير سقف — البوابة المفتوحة مش بتأثر
{
  const { cp, offers } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp);
  cp.generate('C1', p.id, { count: 6, date: '2027-02-01' }, 'ops1');
  ok(offers.length === 6, 'من غير سقف مفيش حد', String(offers.length));
  ok(cp.capacityOf(p.id, '2027-02-01').limit === null, 'السقف null');
}

// ٥) capacity_action=تحذير — بيمر ويسجل
{
  const { cp, offers, audited } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp, { capacity_qty: 1, capacity_unit: 'نقلة', capacity_per: 'يوم', capacity_action: 'تحذير' });
  const g = cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');
  ok(g.ok && offers.length === 2, 'وضع التحذير: التعدي بيمر', String(offers.length));
  ok(g.capacity_warnings.length === 1 && g.capacity_warnings[0].includes('السقف'), 'التحذير رجع في النتيجة', JSON.stringify(g.capacity_warnings));
  ok(audited.some((x) => x.action === 'contract_plan_capacity_warn'), 'التحذير اتسجل في التدقيق');
}

// ٦) الطلبات المنفذة بتحسب برضه (مش بس المتولدة)
{
  const { cp } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp, { capacity_qty: 2, capacity_unit: 'نقلة', capacity_per: 'يوم' });
  const g = cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');
  cp.markDelivered('C1', p.id, g.orders[0].offer, {}, 'ops1');
  const cap = cp.capacityOf(p.id, '2027-02-01');
  ok(cap.used === 2, 'المنفذ لسه محسوب في الطاقة', String(cap.used));
  throws(() => cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1'), 'التسليم مش بيفضي الطاقة', 409);
}

// ٧) الأسبوع: التجميع عبر حدود الأسبوع (الاثنين ← الأحد)
{
  const { cp } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp, { capacity_qty: 3, capacity_unit: 'نقلة', capacity_per: 'أسبوع' });
  cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');   // الاثنين
  cp.generate('C1', p.id, { count: 1, date: '2027-02-07' }, 'ops1');   // الأحد، نفس الأسبوع
  const cap = cp.capacityOf(p.id, '2027-02-03');
  ok(cap.from === '2027-02-01' && cap.to === '2027-02-07', 'حدود الأسبوع مظبوطة', cap.from + ' ← ' + cap.to);
  ok(cap.used === 3, '٣ نقلات في الأسبوع', String(cap.used));
  throws(() => cp.generate('C1', p.id, { count: 1, date: '2027-02-05' }, 'ops1'), 'الأسبوع خلص — رفض', 409);
  const next = cp.generate('C1', p.id, { count: 1, date: '2027-02-08' }, 'ops1');
  ok(next.ok, 'الأسبوع اللي بعده فاضي — مسموح');
}

// ٨) وحدة الطن: السقف بيتحسب بالكمية مش بعدد الطلبات
{
  const { cp } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp, { qty_unit: 'طن', total_qty: 100, agreed_price: 350, capacity_qty: 50, capacity_unit: 'طن', capacity_per: 'يوم',
    schedule: [{ due_date: '2027-01-15', amount: 35000, method: 'تحويل بنكي' }] });
  cp.generate('C1', p.id, { qty: 20, count: 2, date: '2027-02-01' }, 'ops1');
  const cap = cp.capacityOf(p.id, '2027-02-01');
  ok(cap.used === 40, '٤٠ طن مستخدمة', String(cap.used));
  throws(() => cp.generate('C1', p.id, { qty: 20, count: 1, date: '2027-02-01' }, 'ops1'), '٦٠ طن تعدّي السقف (٥٠)', 409);
  ok(cp.generate('C1', p.id, { qty: 10, count: 1, date: '2027-02-01' }, 'ops1').ok, '٥٠ بالظبط مسموح');
}

// ٩) التاريخ اللي بره مدى الخطة لسه بيتقفل ببوابة النافذة قبل الطاقة
{
  const { cp } = boot({ plan_capacity_gate: 'on' });
  const p = active(cp, { capacity_qty: 1, capacity_unit: 'نقلة', capacity_per: 'يوم' });
  throws(() => cp.generate('C1', p.id, { count: 1, date: '2027-05-01' }, 'ops1'), 'بره المدى مرفوض (بوابة النافذة)', 409);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
