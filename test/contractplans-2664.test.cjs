'use strict';
// بند 2664 — إيقاف مؤقت واستئناف خطة النقل.
//   الإيقاف بيمنع توليد طلبات جديدة بس: الكمية الإجمالية والجدول الزمني مايتلمسوش،
//   والطلبات المتولدة قبل الإيقاف بتفضل زي ما هي.
//   node test/contractplans-2664.test.cjs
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

// 1) الإيقاف بيمنع التوليد ومابيغيّرش الكمية ولا الجدول الزمني
{
  const { cp, audited } = boot();
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');
  const before = cp.rowOf('C1', p.id);
  const paused = cp.pause('C1', p.id, 'تعليق مؤقت لحين مراجعة الطريق', 'ops1');
  ok(paused.paused === true, 'الخطة بقت موقوفة');
  ok(paused.pause_reason === 'تعليق مؤقت لحين مراجعة الطريق', 'سبب الإيقاف محفوظ', paused.pause_reason);
  ok(!!paused.paused_at, 'وقت الإيقاف متسجل');
  ok(paused.status === 'شغالة', 'الحالة فضلت شغالة بعد الإيقاف', paused.status);
  ok(paused.total_qty === before.total_qty, 'الكمية الإجمالية مااتغيرتش', paused.total_qty + '/' + before.total_qty);
  ok(paused.start_date === before.start_date && paused.end_date === before.end_date, 'الجدول الزمني مااتغيرش');
  ok(cp.ordersOf(p.id).length === 2, 'الطلبات المتولدة قبل الإيقاف فضلت زي ما هي', String(cp.ordersOf(p.id).length));
  ok(cp.meter('C1', p.id).committed === 2, 'العدّاد مااتأثرش بالإيقاف');
  throws(() => cp.generate('C1', p.id, { count: 1 }, 'ops1'), 'توليد وهو موقوفة مرفوض', 409);
  ok(cp.ordersOf(p.id).length === 2, 'مفيش طلب اتولد بعد الإيقاف');
  ok(cp.due('2027-02-01').every((x) => x.id !== p.id), 'الخطة الموقوفة مش في قايمة المستحق');
  ok(audited.some((x) => x.action === 'contract_plan_pause'), 'الإيقاف اتسجل في التدقيق');
  ok(g.orders.length === 2, 'التوليد اللي قبل الإيقاف كان سليم');
}

// 2) الاستئناف بيرجّع التوليد
{
  const { cp, audited } = boot();
  const p = active(cp);
  cp.pause('C1', p.id, 'مراجعة سعر السولار', 'ops1');
  const r = cp.resume('C1', p.id, 'ops1');
  ok(r.paused === false, 'الخطة رجعت شغالة');
  ok(r.pause_reason === null && r.paused_at === null, 'بيانات الإيقاف اتشالت من الخطة');
  const g = cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1');
  ok(g.ok && g.orders.length === 1, 'التوليد رجع يشتغل بعد الاستئناف');
  ok(cp.due('2027-02-01').some((x) => x.id === p.id), 'الخطة رجعت في قايمة المستحق');
  ok(audited.some((x) => x.action === 'contract_plan_resume'), 'الاستئناف اتسجل في التدقيق');
}

// 3) ترتيب الحالات
{
  const { cp } = boot();
  const draft = cp.create('C1', base, 'client1');
  throws(() => cp.pause('C1', draft.id, 'إيقاف مسودة', 'ops1'), 'إيقاف مسودة مرفوض', 409);
  cp.approve('C1', draft.id, 'staff', 'ops1');
  throws(() => cp.pause('C1', draft.id, 'إيقاف معتمدة', 'ops1'), 'إيقاف معتمدة (قبل التشغيل) مرفوض', 409);
  const p = cp.start('C1', draft.id, 'ops1');
  throws(() => cp.resume('C1', p.id, 'ops1'), 'استئناف خطة مش موقوفة مرفوض', 409);
  throws(() => cp.pause('C1', p.id, 'ا', 'ops1'), 'إيقاف بسبب قصير مرفوض', 400);
  cp.pause('C1', p.id, 'سبب كافي', 'ops1');
  throws(() => cp.pause('C1', p.id, 'إيقاف تاني', 'ops1'), 'إيقاف خطة موقوفة تاني مرفوض', 409);
}

// 4) الإيقاف مايمسحش المدفوع ولا إصدار الخطة
{
  const { cp } = boot();
  const p = active(cp);
  cp.pay('C1', p.id, { amount: 84000, method: 'تحويل بنكي', paid_on: '2027-01-10' }, 'acc1');
  const r = cp.pause('C1', p.id, 'توقف لحين مراجعة الحساب', 'ops1');
  ok(r.version === 1, 'إصدار الخطة مااتغيرش بالإيقاف', String(r.version));
  ok(r.paid_total === 84000, 'المدفوع محفوظ بعد الإيقاف', String(r.paid_total));
  const rec = cp.reconcile('C1', p.id);
  ok(rec.partial.length === 1 && rec.outstanding === 126000, 'المطابقة سليمة بعد الإيقاف (جزئي ٨٤ ألف من ٢١٠)');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
