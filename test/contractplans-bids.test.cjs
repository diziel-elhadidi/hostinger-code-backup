// ITEM: PLAN-VENDOR-BIDS-OPEN
'use strict';
// بند «تقديم الوكلاء والموردين على الخطة» — تعريف محمد الموسّع ٢٠٢٦-١٢-٢٨.
//   التقديم على الخطة وهي **شغالة** بس (مفتاح plan_bids_gate شغال افتراضيًا)،
//   بجولات: التعديل بيبقى جولة جديدة، والسحب قبل القرار، والقرار للستاف (ديزل).
//   القبول بيفتح عقد مسودة تلقائي على نفس الطرف.
//   node test/contractplans-bids.test.cjs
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
  db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, tax_class TEXT, name_ar TEXT, active INTEGER DEFAULT 1)');
  db.exec("INSERT INTO parties (code,type,tax_class,name_ar,active) VALUES ('C1','عميل مباشر','شركة','شركة النيل',1),('C2','عميل مباشر','شركة','مزرعة الدلتا',1),('K1','عميل باطن','مقاول','مقاول الصحراء',1),('K2','مورد','مقاول','مقاول الدلتا',1),('K9','مورد','شركة','مورد موقوف',0)");
  const audited = [];
  const cp = create({
    db,
    now: () => '2026-12-28T09:00:00.000Z',
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => Object.assign({ payment_methods: ['نقدي', 'تحويل بنكي', 'شيك'] }, settings || {}),
    insertOffer: () => 'OF-1',
    guard: () => {},
  });
  cp.ensure();
  return { db, cp, audited };
}

const base = {
  name: 'نقل رمل', entity_kind: 'مصنع', entity_name: 'مصنع النيل',
  from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 20, qty_unit: 'نقلة', agreed_price: 4000,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [{ due_date: '2027-01-15', amount: 80000, method: 'تحويل بنكي' }],
};
const draft = (cp) => cp.create('C1', base, 'client1');
const active = (cp) => { const p = draft(cp); cp.approve('C1', p.id, 'staff', 'ops1'); return cp.start('C1', p.id, 'ops1'); };
const BID = { kind: 'مقاول', price: 3800, trucks: 5, available_from: '2027-01-05' };
BID.kind = 'وكيل';

// ١) تقديم على خطة شغالة
{
  const { cp, audited } = boot();
  const p = active(cp);
  const b = cp.addBid('K1', p.id, BID, 'K1');
  ok(b && b.status === 'مقدّم' && b.round === 1, 'التقديم اتسجل جولة ١', JSON.stringify({ s: b && b.status, r: b && b.round }));
  ok(b.price === 3800 && b.trucks === 5, 'السعر وعدد العربيات محفوظين', b.price + '/' + b.trucks);
  ok(cp.bidsOf(p.id).length === 1, 'التقديمات على الخطة = ١');
  ok(audited.some((x) => x.action === 'contract_plan_bid'), 'التقديم اتسجل في التدقيق');
}

// ٢) التقديم على خطة مش شغالة مرفوض
{
  const { cp } = boot();
  const d = draft(cp);
  throws(() => cp.addBid('K1', d.id, BID, 'K1'), 'تقديم على مسودة مرفوض', 409);
  cp.approve('C1', d.id, 'staff', 'ops1');
  throws(() => cp.addBid('K1', d.id, BID, 'K1'), 'تقديم على معتمدة (قبل التشغيل) مرفوض', 409);
  const p = active(cp);
  cp.pause('C1', p.id, 'وقفة العميل', 'client1');
  throws(() => cp.addBid('K1', p.id, BID, 'K1'), 'تقديم على موقوفة مرفوض', 409);
}

// ٣) التقديم بيتقفل أول ما الخطة تتقفل
{
  const { cp, db } = boot();
  const p = active(cp);
  cp.addBid('K1', p.id, BID, 'K1');
  db.prepare("UPDATE contract_plans SET status='مقفلة' WHERE id=?").run(p.id);
  throws(() => cp.addBid('K2', p.id, Object.assign({}, BID, { kind: 'مورد' }), 'K2'), 'تقديم على خطة مقفلة مرفوض', 409);
  ok(cp.bidsOf(p.id).length === 1, 'مفيش تقديم اتسجل بعد القفل');
}

// ٤) تقديم مكرر بدون سحب + الجولة التانية بعد السحب
{
  const { cp } = boot();
  const p = active(cp);
  const b1 = cp.addBid('K1', p.id, BID, 'K1');
  throws(() => cp.addBid('K1', p.id, BID, 'K1'), 'تقديم تاني بدون سحب مرفوض', 409);
  const w = cp.withdrawBid('K1', p.id, b1.id, 'K1');
  ok(w.status === 'مسحوب', 'السحب اشتغل', w.status);
  const b2 = cp.addBid('K1', p.id, Object.assign({}, BID, { price: 3700 }), 'K1');
  ok(b2.round === 2 && b2.price === 3700, 'الجولة ٢ بسعر جديد', b2.round + '/' + b2.price);
  ok(cp.bidsOf(p.id).length === 2, 'التاريخ فيه الجولتين', String(cp.bidsOf(p.id).length));
}

// ٥) السحب على المقدّم بس
{
  const { cp } = boot();
  const p = active(cp);
  const b = cp.addBid('K1', p.id, BID, 'K1');
  throws(() => cp.withdrawBid('K2', p.id, b.id, 'K2'), 'سحب تقديم طرف تاني مرفوض', 403);
  const acc = cp.decideBid(p.id, b.id, 'accept', 'أحسن سعر', 'ops1');
  throws(() => cp.withdrawBid('K1', p.id, b.id, 'K1'), 'سحب تقديم اتقرر فيه مرفوض', 409);
  ok(acc.bid.status === 'مقبول', 'القبول واخد مكانه');
}

// ٦) القرار: قبول بيفتح عقد مسودة تلقائي
{
  const { cp } = boot();
  const p = active(cp);
  const b = cp.addBid('K1', p.id, BID, 'K1');
  const d = cp.decideBid(p.id, b.id, 'accept', 'أحسن سعر', 'ops1');
  ok(d.bid.status === 'مقبول' && d.bid.decided_by === 'ops1', 'القبول مسجل بمين', d.bid.status + '/' + d.bid.decided_by);
  ok(!!d.contract, 'العقد المسودة اتفتح تلقائي');
  ok(d.contract.status === 'مسودة' && d.contract.party_code === 'K1', 'العقد على نفس الطرف وحالته مسودة', d.contract.status + '/' + d.contract.party_code);
  ok(d.contract.price === 3800 && d.contract.scope_qty === 5, 'شروط العقد من التقديم', d.contract.price + '/' + d.contract.scope_qty);
  ok(!!d.contract.hash && d.contract.hash.length === 64, 'العقد له بصمة', String(d.contract.hash).slice(0, 8));
  throws(() => cp.decideBid(p.id, b.id, 'accept', '', 'ops1'), 'قرار تاني على نفس التقديم مرفوض', 409);
}

// ٧) الرفض مبيفتحش عقد
{
  const { cp } = boot();
  const p = active(cp);
  const b = cp.addBid('K1', p.id, BID, 'K1');
  const d = cp.decideBid(p.id, b.id, 'reject', 'السعر عالي', 'ops1');
  ok(d.bid.status === 'مرفوض' && d.contract === null, 'الرفض مبيفتحش عقد', String(d.contract));
  ok(cp.contractsOf(p.id).length === 0, 'مفيش عقود على الخطة');
}

// ٨) قرار غلط أو تقديم مش موجود
{
  const { cp } = boot();
  const p = active(cp);
  const b = cp.addBid('K1', p.id, BID, 'K1');
  throws(() => cp.decideBid(p.id, b.id, 'maybe', '', 'ops1'), 'قرار مش معروف مرفوض', 400);
  throws(() => cp.decideBid(p.id, 999, 'accept', '', 'ops1'), 'تقديم مش موجود ٤٠٤', 404);
}

// ٩) رفض البيانات الغلط في التقديم
{
  const { cp } = boot();
  const p = active(cp);
  throws(() => cp.addBid('K1', p.id, Object.assign({}, BID, { kind: 'سواق' }), 'K1'), 'نوع مقدّم مش وكيل/مورد مرفوض', 400);
  throws(() => cp.addBid('K1', p.id, Object.assign({}, BID, { price: 0 }), 'K1'), 'سعر صفر مرفوض', 400);
  throws(() => cp.addBid('K1', p.id, Object.assign({}, BID, { trucks: -2 }), 'K1'), 'عربيات سالبة مرفوضة', 400);
  throws(() => cp.addBid('K1', p.id, Object.assign({}, BID, { available_from: 'غدًا' }), 'K1'), 'تاريخ إتاحة غلط مرفوض', 400);
  throws(() => cp.addBid('K9', p.id, Object.assign({}, BID, { kind: 'مورد' }), 'K9'), 'طرف موقوف مرفوض', 409);
  throws(() => cp.addBid('K8', p.id, BID, 'K8'), 'طرف مش موجود ٤٠٤', 404);
  throws(() => cp.addBid('K1', 999, BID, 'K1'), 'خطة مش موجودة ٤٠٤', 404);
}

// ١٠) راوت الستاف للقبول + راوت العميل للعرض
{
  const { cp } = boot();
  const p = active(cp);
  const b = cp.addBid('K1', p.id, BID, 'K1');
  let got = null;
  const st = { res: {}, u: { username: 'ops1' }, b: {}, send: (res, code, body) => { got = { code, body }; return true; }, nf: (m) => { const e = new Error(m); e.status = 404; throw e; } };
  ok(cp.serveStaff(['contract-plans', String(p.id), 'bids'], 'GET', st) === true && got.body.bids.length === 1, 'GET /:id/bids للستاف');
  got = null;
  ok(cp.serveStaff(['contract-plans', String(p.id), 'bids', String(b.id), 'accept'], 'POST', st) === true, 'POST /:id/bids/:bid/accept للستاف');
  ok(got.body.bid.status === 'مقبول' && !!got.body.contract, 'القبول من الراوت بيفتح العقد');
  const cl = { res: {}, u: { username: 'client1' }, b: {}, send: (res, code, body) => { got = { code, body }; return true; }, nf: (m) => { const e = new Error(m); e.status = 404; throw e; }, forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, context: () => ({ kind: 'client', p: { code: 'C1' } }) };
  got = null;
  ok(cp.serve(['api', 'contract-plans', String(p.id), 'bids'], 'GET', cl) === true && got.body.bids.length === 1, 'العميل يشوف التقديمات على خطته');
  const other = { res: {}, u: { username: 'client2' }, b: {}, send: () => true, nf: (m) => { const e = new Error(m); e.status = 404; throw e; }, forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, context: () => ({ kind: 'client', p: { code: 'C2' } }) };
  throws(() => cp.serve(['api', 'contract-plans', String(p.id), 'bids'], 'GET', other), 'عميل تاني مايشوفش تقديمات خطة غيره', 404);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
