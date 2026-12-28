'use strict';
// بند 2659 — توليد الطلبات تلقائيًا بالسعر المتفق عليه.
//   الطلب بيتولد من الخطة الشغالة: نفس الطرف والمسار ونوع العربية، والسعر من الخطة،
//   والكمية محسوبة على المتبقي. مفيش سعر جاي مع الطلب، ومفيش توليد فوق الكمية أو وهي موقوفة.
//   node test/contractplans-2659.test.cjs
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
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('K1','عميل باطن','مقاول الصحراء')");
  const audited = [], offers = [], guarded = [];
  let seq = 0;
  const clock = { t: '2026-12-28T09:00:00.000Z' };
  const cp = create({
    db,
    now: () => clock.t,
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => ({ payment_methods: ['نقدي', 'تحويل بنكي', 'إنستاباي', 'شيك'] }),
    insertOffer: (row, by) => { offers.push(Object.assign({ by }, row)); seq += 1; return 'OF-' + String(seq).padStart(4, '0'); },
    guard: (party, by, row, meta) => guarded.push({ party, row, meta }),
  });
  cp.ensure();
  return { db, cp, audited, offers, guarded, clock };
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

function active(cp, extra) {
  const p = cp.create('C1', Object.assign({}, base, extra || {}), 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  return cp.start('C1', p.id, 'ops1');
}

// 1) التوليد بالسعر المتفق وبكيان الخطة
{
  const { cp, offers, guarded, audited } = boot();
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 3, date: '2027-02-01' }, 'ops1');
  ok(g.ok && g.orders.length === 3, 'التوليد ولّد ٣ طلبات', String(g.orders.length));
  ok(g.orders.every((o) => o.price === 4200), 'كل طلب بسعر الخطة المتفق (4200)', JSON.stringify(g.orders.map((o) => o.price)));
  ok(offers.length === 3 && offers[0].client === 'C1', 'الطلبات اتعملت على نفس الطرف');
  ok(offers[0].from_place === 'الصالحية الجديدة' && offers[0].to_place === 'العاشر من رمضان', 'نفس المسار من الخطة');
  ok(offers[0].truck_type === 'تريلا فرش' && offers[0].cargo === 'رمل', 'نفس نوع العربية والبضاعة');
  ok(offers[0].price === 4200, 'سعر الطلب = السعر المتفق', String(offers[0].price));
  ok(offers[0].notes.includes('#' + p.id), 'الطلب مكتوب عليه رقم الخطة', offers[0].notes);
  ok(guarded.length === 3, 'بوابة الائتمان اتنادت قبل كل طلب', String(guarded.length));
  ok(audited.some((x) => x.action === 'contract_plan_generate'), 'التوليد اتسجل في التدقيق');
  ok(g.committed === 3 && g.remaining === 47, 'العدّاد اتحدّث بعد التوليد', g.committed + '/' + g.remaining);
}

// 2) الكمية مش بتعدّي الإجمالي
{
  const { cp, offers } = boot();
  const p = active(cp, { total_qty: 5, schedule: [{ due_date: '2027-01-15', amount: 21000, method: 'نقدي' }] });
  throws(() => cp.generate('C1', p.id, { count: 6 }, 'ops1'), 'توليد أكبر من الكمية الإجمالية مرفوض', 409);
  ok(offers.length === 0, 'مفيش طلب اتولد من المحاولة المرفوضة');
  cp.generate('C1', p.id, { count: 5, date: '2027-02-01' }, 'ops1');
  ok(offers.length === 5, 'التوليد لحد الكمية بالظبط مسموح');
  throws(() => cp.generate('C1', p.id, { count: 1 }, 'ops1'), 'توليد بعد ما الكمية خلصت مرفوض', 409);
  ok(cp.due('2026-12-28').length === 0 || cp.due('2026-12-28').every((x) => x.id !== p.id), 'الخطة الخالصة مش داخلة في قايمة المستحق');
}

// 3) التوليد على الخطة الشغالة بس
{
  const { cp, offers } = boot();
  const draft = cp.create('C1', base, 'client1');
  throws(() => cp.generate('C1', draft.id, { count: 1 }, 'ops1'), 'توليد من مسودة مرفوض', 409);
  cp.approve('C1', draft.id, 'staff', 'ops1');
  throws(() => cp.generate('C1', draft.id, { count: 1 }, 'ops1'), 'توليد من معتمدة (قبل التشغيل) مرفوض', 409);
  ok(offers.length === 0, 'مفيش طلب اتولد قبل التشغيل');
}

// 4) السعر ما يجيش من الطلب
{
  const { cp } = boot();
  const p = active(cp);
  throws(() => cp.generate('C1', p.id, { count: 1, price: 3000 }, 'ops1'), 'سعر جاي مع طلب التوليد مرفوض', 400);
  throws(() => cp.generate('C1', p.id, { count: 1, unit_price: 3000 }, 'ops1'), 'سعر وحدة جاي مع طلب التوليد مرفوض', 400);
}

// 5) كمية بالطن: الطلب بياخد الحمولة وسعر الوحدة
{
  const { cp, offers } = boot();
  const p = active(cp, { qty_unit: 'طن', total_qty: 100, agreed_price: 350, schedule: [
    { due_date: '2027-01-15', amount: 20000, method: 'تحويل بنكي' },
    { due_date: '2027-02-15', amount: 15000, method: 'شيك' },
  ] });
  const g = cp.generate('C1', p.id, { qty: 20, count: 2, date: '2027-02-01' }, 'ops1');
  ok(g.orders.length === 2 && g.orders[0].qty === 20, 'كل طلب ٢٠ طن', String(g.orders[0].qty));
  ok(offers[0].tons === 20 && offers[0].unit_price === 350, 'الحمولة وسعر الطن من الخطة', offers[0].tons + '/' + offers[0].unit_price);
  ok(offers[0].price === 7000, 'قيمة الطلب = ٢٠ × ٣٥٠', String(offers[0].price));
  ok(g.committed === 40 && g.remaining === 60, 'العدّاد بالطن مظبوط', g.committed + '/' + g.remaining);
}

// 6) قايمة المستحق للـcron
{
  const { cp } = boot();
  const p = active(cp, { start_date: '2027-01-01', end_date: '2027-03-31' });
  ok(cp.due('2026-12-28').every((x) => x.id !== p.id), 'خطة لسه ما بدأتش مش في المستحق');
  ok(cp.due('2027-02-01').some((x) => x.id === p.id), 'خطة جوه مداها في المستحق');
  ok(cp.due('2027-05-01').every((x) => x.id !== p.id), 'خطة انتهى مداها مش في المستحق');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
