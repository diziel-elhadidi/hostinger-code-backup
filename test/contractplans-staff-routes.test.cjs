'use strict';
// ملاحظات الواجهة على contractplans — الفجوات التلاتة:
//   ١) راوتا سداد للستاف: POST /api/contract-plans/:id/pay و :id/payments
//   ٢) list() بيرجّع moved و committed لكل صف (من غير نداء meter لكل صف)
//   ٣) lists().contractors — قايمة المقاولين بدل كود يدوي
//   node test/contractplans-staff-routes.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create } = require('../contractplans.js');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); }
};

function boot() {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, tax_class TEXT, name_ar TEXT, name_en TEXT, phone TEXT, active INTEGER DEFAULT 1)");
  db.exec("INSERT INTO parties (code,type,tax_class,name_ar,phone,active) VALUES " +
    "('C1','عميل مباشر','شركة','شركة النيل','0100',1)," +
    "('K1','عميل باطن','مقاول','مقاول الصحراء','0101',1)," +
    "('K2','مورد','مقاول','مقاول الدلتا','0102',1)," +
    "('K3','مورد','شركة','مورد أسمنت','0103',1)," +
    "('K4','عميل باطن','مقاول','مقاول متوقف','0104',0)");
  let seq = 0;
  const cp = create({
    db,
    now: () => '2026-12-28T09:00:00.000Z',
    audit: () => {},
    settings: () => ({ payment_methods: ['نقدي', 'تحويل بنكي', 'إنستاباي', 'شيك'] }),
    insertOffer: () => { seq += 1; return 'OF-' + seq; },
    guard: () => {},
  });
  cp.ensure();
  return { db, cp };
}

const base = {
  name: 'نقل رمل', entity_kind: 'مصنع', entity_name: 'مصنع النيل', from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 10, qty_unit: 'نقلة', agreed_price: 4000,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [{ due_date: '2027-01-15', amount: 40000, method: 'تحويل بنكي' }],
};

// ١) قايمة المقاولين
{
  const { cp } = boot();
  const L = cp.lists();
  const codes = (L.contractors || []).map((c) => c.code).sort().join(',');
  ok(codes === 'K1,K2', 'قايمة المقاولين فيها المقاولين الفعّالين بس', codes);
  ok(!L.contractors.some((c) => c.code === 'K3'), 'المورد اللي مش مقاول مش في القايمة');
  ok(!L.contractors.some((c) => c.code === 'K4'), 'المقاول المتوقف مش في القايمة');
  ok(L.contractors.every((c) => Object.keys(c).sort().join(',') === 'code,name'), 'القايمة فيها الكود والاسم بس (مفيش تليفون ولا فلوس)', JSON.stringify(Object.keys(L.contractors[0])));
  ok(L.contractors.find((c) => c.code === 'K1').name === 'مقاول الصحراء', 'الاسم العربي ظاهر');
}

// ٢) list() بيرجّع moved و committed لكل صف
{
  const { cp } = boot();
  const p = cp.create('C1', base, 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  cp.start('C1', p.id, 'ops1');
  const g = cp.generate('C1', p.id, { count: 3, date: '2027-02-01' }, 'ops1');
  cp.markDelivered('C1', p.id, g.orders[0].offer, {}, 'ops1');
  const row = cp.list('C1')[0];
  ok(row.committed === 3, 'الصف فيه الملتزم بيه (٣)', String(row.committed));
  ok(row.moved === 1, 'الصف فيه اللي اتنقل (١)', String(row.moved));
  ok(row.total_qty === 10, 'الصف فيه الإجمالي', String(row.total_qty));
  ok(!('schedule' in row), 'الصف خفيف — مفيش جدول سداد جواه');
}

// ٣) راوتا السداد للستاف
{
  const { cp } = boot();
  const p = cp.create('C1', base, 'client1');
  let got = null;
  const c = { res: {}, u: { username: 'acc1' }, b: { amount: 15000, method: 'تحويل بنكي', paid_on: '2027-01-10' }, send: (res, code, body) => { got = { code, body }; return true; }, nf: (m) => { const e = new Error(m); e.status = 404; throw e; } };
  const handled = cp.serveStaff(['contract-plans', String(p.id), 'pay'], 'POST', c);
  ok(handled === true && got.code === 200, 'POST /:id/pay متعامل معاه', String(handled));
  ok(got.body.paid === 15000 && got.body.outstanding === 25000, 'السداد اتسجل والمتبقي ٢٥ ألف', got.body.paid + '/' + got.body.outstanding);
  ok(got.body.schedule[0].state === 'جزئي', 'الموعد بقى جزئي', got.body.schedule[0].state);

  got = null;
  const c2 = { res: {}, u: { username: 'acc1' }, b: { amount: 25000, method: 'تحويل بنكي', paid_on: '2027-01-12' }, send: (res, code, body) => { got = { code, body }; return true; }, nf: (m) => { throw new Error(m); } };
  ok(cp.serveStaff(['contract-plans', String(p.id), 'payments'], 'POST', c2) === true && got.code === 200, 'POST /:id/payments نفس المسار');
  ok(got.body.paid_total === 40000 && got.body.outstanding === 0, 'بعد السداد التاني الجدول اتقفل', got.body.paid_total + '/' + got.body.outstanding);

  got = null;
  const c3 = { res: {}, u: { username: 'acc1' }, send: (res, code, body) => { got = { code, body }; return true; }, nf: (m) => { throw new Error(m); } };
  ok(cp.serveStaff(['contract-plans', String(p.id), 'payments'], 'GET', c3) === true && got.code === 200, 'GET /:id/payments بيرجّع المطابقة');
  ok(got.body.paid_total === 40000 && Array.isArray(got.body.schedule), 'المطابقة فيها المتسدد والجدول');
}

// ٤) السداد الغلط بيرفض من الراوت نفسه (مش بيرجع ٢٠٠)
{
  const { cp } = boot();
  const p = cp.create('C1', base, 'client1');
  let err = null;
  const c = { res: {}, u: { username: 'acc1' }, b: { amount: 0, method: 'نقدي' }, send: () => { throw new Error('ماكانش المفروض يبعت ٢٠٠'); }, nf: (m) => { throw new Error(m); } };
  try { cp.serveStaff(['contract-plans', String(p.id), 'pay'], 'POST', c); } catch (e) { err = e; }
  ok(!!err && err.status === 400, 'سداد بمبلغ صفر بيرفض ٤٠٠ من الراوت', err && err.status);
}

// ٥) خطة مش موجودة = ٤٠٤ على راوت السداد
{
  const { cp } = boot();
  let err = null;
  const c = { res: {}, u: { username: 'acc1' }, b: { amount: 1000, method: 'نقدي' }, send: () => true, nf: (m) => { const e = new Error(m); e.status = 404; throw e; } };
  try { cp.serveStaff(['contract-plans', '999', 'pay'], 'POST', c); } catch (e) { err = e; }
  ok(!!err && err.status === 404, 'سداد على خطة مش موجودة = ٤٠٤', err && err.status);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
