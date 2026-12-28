'use strict';
// بند 2660 — عدّاد الكمية: اتنقل كام من الإجمالي.
//   total / committed / moved / remaining / pct، والتنفيذ بينقل الكمية من «ملتزم» لـ«اتنقل».
//   node test/contractplans-2660.test.cjs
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

// 1) العدّاد قبل أي طلب
{
  const { cp } = boot();
  const p = active(cp);
  const m = cp.meter('C1', p.id);
  ok(m.total_qty === 50 && m.committed === 0 && m.moved === 0 && m.remaining === 50, 'عدّاد البداية: ٠ من ٥٠', JSON.stringify([m.moved, m.total_qty]));
  ok(m.pct === 0 && m.orders === 0 && m.over === false, 'نسبة ٠ ومفيش طلبات ولا زيادة');
  ok(m.status === 'شغالة' && m.paused === false, 'حالة الخطة ظاهرة في العدّاد');
}

// 2) التوليد بيزوّد الملتزم بيه بس — «اتنقل» بيفضل صفر لحد التنفيذ
{
  const { cp } = boot();
  const p = active(cp);
  cp.generate('C1', p.id, { count: 3, date: '2027-02-01' }, 'ops1');
  const m = cp.meter('C1', p.id);
  ok(m.committed === 3 && m.moved === 0, '٣ طلبات متولدة: ملتزم ٣ واتنقل ٠', m.committed + '/' + m.moved);
  ok(m.remaining === 47 && m.open_orders === 3, 'المتبقي ٤٧ والطلبات المفتوحة ٣');
}

// 3) التنفيذ بينقل الكمية للعدّاد
{
  const { cp, audited } = boot();
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 3, date: '2027-02-01' }, 'ops1');
  const d = cp.markDelivered('C1', p.id, g.orders[0].offer, {}, 'ops1');
  ok(d.meter.moved === 1 && d.meter.committed === 3, 'طلب متنفذ: اتنقل ١ من ٣ ملتزم');
  ok(d.meter.remaining === 47, 'المتبقي مااتغيرش بالتنفيذ', String(d.meter.remaining));
  ok(d.meter.pct === 2, 'النسبة ٢٪ (١ من ٥٠)', String(d.meter.pct));
  ok(audited.some((x) => x.action === 'contract_plan_delivered'), 'التنفيذ اتسجل في التدقيق');
  cp.markDelivered('C1', p.id, g.orders[1].offer, {}, 'ops1');
  const m = cp.meter('C1', p.id);
  ok(m.moved === 2 && m.pct === 4, 'طلبين متنفذين: اتنقل ٢ ونسبة ٤٪', m.moved + '/' + m.pct);
}

// 4) التنفيذ ما يتكررش والكمية ما تعدّيش الطلب
{
  const { cp } = boot();
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1');
  cp.markDelivered('C1', p.id, g.orders[0].offer, {}, 'ops1');
  throws(() => cp.markDelivered('C1', p.id, g.orders[0].offer, {}, 'ops1'), 'تنفيذ نفس الطلب تاني مرفوض', 409);
  throws(() => cp.markDelivered('C1', p.id, 'OF-9999', {}, 'ops1'), 'طلب مش من الخطة مرفوض', 404);
}

{
  const { cp } = boot();
  const p = active(cp, { qty_unit: 'طن', total_qty: 100, agreed_price: 350,
    schedule: [{ due_date: '2027-01-15', amount: 35000, method: 'تحويل بنكي' }] });
  const g = cp.generate('C1', p.id, { qty: 20, count: 1, date: '2027-02-01' }, 'ops1');
  throws(() => cp.markDelivered('C1', p.id, g.orders[0].offer, { qty: 25 }, 'ops1'), 'كمية منفذة أكبر من كمية الطلب مرفوضة', 400);
  const d = cp.markDelivered('C1', p.id, g.orders[0].offer, { qty: 18 }, 'ops1');
  ok(d.meter.moved === 18 && d.meter.committed === 18, 'الكمية الفعلية ١٨ طن بدل ٢٠ اتسجلت', d.meter.moved + '/' + d.meter.committed);
  ok(d.meter.remaining === 82, 'المتبقي ٨٢ طن', String(d.meter.remaining));
}

// 5) العدّاد بالطن والنسبة
{
  const { cp } = boot();
  const p = active(cp, { qty_unit: 'طن', total_qty: 40, agreed_price: 100,
    schedule: [{ due_date: '2027-01-15', amount: 4000, method: 'نقدي' }] });
  const g = cp.generate('C1', p.id, { qty: 10, count: 2, date: '2027-02-01' }, 'ops1');
  cp.markDelivered('C1', p.id, g.orders[0].offer, {}, 'ops1');
  const m = cp.meter('C1', p.id);
  ok(m.moved === 10 && m.committed === 20 && m.remaining === 20, 'طن: اتنقل ١٠ من ٢٠ ملتزم ومتبقي ٢٠', JSON.stringify(m));
  ok(m.pct === 25, 'النسبة ٢٥٪ (١٠ من ٤٠)', String(m.pct));
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
