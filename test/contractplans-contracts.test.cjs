// ITEM: PLAN-CONTRACT-SNAPSHOTS
'use strict';
// بند «تعاقدات بتتفتح على الخطة» — تعريف محمد الموسّع ٢٠٢٦-١٢-٢٨.
//   العقد بيتفتح تلقائي عند قبول التقديم (مسودة)، ديزل يبعته، والطرف يوقّعه.
//   النسخة الثابتة هي المرجع: العقد يتغير بعد الإرسال ⇒ التوقيع يترفض (نفس قاعدة contractsign.js).
//   node test/contractplans-contracts.test.cjs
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
  db.exec("INSERT INTO parties (code,type,tax_class,name_ar,active) VALUES ('C1','عميل مباشر','شركة','شركة النيل',1),('K1','عميل باطن','مقاول','مقاول الصحراء',1),('K2','مورد','مقاول','مقاول الدلتا',1)");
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
const active = (cp) => { const p = cp.create('C1', base, 'client1'); cp.approve('C1', p.id, 'staff', 'ops1'); return cp.start('C1', p.id, 'ops1'); };

// ١) فتح عقد على خطة شغالة — مسودة بلقطة وبصمة
{
  const { cp, audited } = boot();
  const p = active(cp);
  const c = cp.openContract(p.id, { party_code: 'K1', kind: 'وكيل', scope_qty: 5, scope_unit: 'عربية', price: 3800, price_unit: 'نقلة' }, 'ops1');
  ok(c.status === 'مسودة', 'العقد اتفتح مسودة', c.status);
  ok(c.party_code === 'K1' && c.price === 3800 && c.scope_qty === 5, 'شروط العقد محفوظة', c.party_code + '/' + c.price + '/' + c.scope_qty);
  ok(!!c.hash && c.hash.length === 64, 'البصمة ٦٤ حرف', String(c.hash).slice(0, 10));
  ok(audited.some((x) => x.action === 'contract_plan_contract_open'), 'الفتح اتسجل في التدقيق');
}

// ٢) الفتح على خطة مش شغالة مرفوض (البوابة شغالة افتراضيًا)
{
  const { cp } = boot();
  const d = cp.create('C1', base, 'client1');
  throws(() => cp.openContract(d.id, { party_code: 'K1', price: 3800 }, 'ops1'), 'عقد على مسودة مرفوض', 409);
  throws(() => cp.openContract(d.id, { party_code: 'K9', price: 3800 }, 'ops1'), 'طرف مش موجود ٤٠٤', 404);
}

// ٣) إرسال العقد
{
  const { cp } = boot();
  const p = active(cp);
  const c = cp.openContract(p.id, { party_code: 'K1', kind: 'وكيل', price: 3800 }, 'ops1');
  const sent = cp.sendContract(p.id, c.id, 'ops1');
  ok(sent.status === 'مرسل' && !!sent.sent_at, 'العقد اتبعت واتسجل وقته', sent.status + '/' + sent.sent_at);
  throws(() => cp.sendContract(p.id, c.id, 'ops1'), 'إرسال تاني مرفوض', 409);
  throws(() => cp.sendContract(p.id, 999, 'ops1'), 'عقد مش موجود ٤٠٤', 404);
}

// ٤) التوقيع: الطرف صاحب العقد بس، وعلى المرسل بس
{
  const { cp } = boot();
  const p = active(cp);
  const c = cp.openContract(p.id, { party_code: 'K1', kind: 'وكيل', price: 3800 }, 'ops1');
  throws(() => cp.signContract('K1', p.id, c.id, { name: 'محمود' }, 'K1'), 'توقيع على مسودة (قبل الإرسال) مرفوض', 409);
  cp.sendContract(p.id, c.id, 'ops1');
  throws(() => cp.signContract('K2', p.id, c.id, { name: 'حد تاني' }, 'K2'), 'توقيع من طرف تاني مرفوض', 403);
  const sg = cp.signContract('K1', p.id, c.id, { name: 'محمود عبد الله', ip: '41.32.1.9' }, 'K1');
  ok(sg.status === 'موقّع' && sg.signed_by === 'محمود عبد الله', 'العقد اتوقّع باسم صاحبه', sg.status + '/' + sg.signed_by);
  ok(!!sg.signed_at, 'وقت التوقيع مسجل', sg.signed_at);
  throws(() => cp.signContract('K1', p.id, c.id, { name: 'تاني' }, 'K1'), 'توقيع تاني مرفوض', 409);
}

// ٥) البصمة: العقد يتغير بعد الإرسال ⇒ التوقيع يترفض
{
  const { cp, db } = boot();
  const p = active(cp);
  const c = cp.openContract(p.id, { party_code: 'K1', kind: 'وكيل', price: 3800 }, 'ops1');
  cp.sendContract(p.id, c.id, 'ops1');
  // تغيير الشروط جوه اللقطة من غير ما البصمة تتغير — محاكاة تعديل في القاعدة
  const row = db.prepare('SELECT snapshot FROM contract_plan_contracts WHERE id=?').get(c.id);
  db.prepare('UPDATE contract_plan_contracts SET snapshot=? WHERE id=?').run(String(row.snapshot).replace('3800', '3200'), c.id);
  throws(() => cp.signContract('K1', p.id, c.id, { name: 'محمود' }, 'K1'), 'العقد اتغير بعد الإرسال — التوقيع مرفوض', 409);
  const still = cp.contractsOf(p.id).find((x) => x.id === c.id);
  ok(still.status === 'مرسل', 'العقد لسه مرسل — مفيش توقيع اتحفظ', still.status);
}

// ٦) السيناريو الكامل: تقديم → سحب → قرار → عقد مسودة → إرسال → توقيع
{
  const { cp, audited } = boot();
  const p = active(cp);
  const b1 = cp.addBid('K1', p.id, { kind: 'وكيل', price: 3900, trucks: 4 }, 'K1');
  cp.withdrawBid('K1', p.id, b1.id, 'K1');
  const b2 = cp.addBid('K1', p.id, { kind: 'وكيل', price: 3700, trucks: 6 }, 'K1');
  ok(b2.round === 2, 'الجولة ٢', String(b2.round));
  const acc = cp.decideBid(p.id, b2.id, 'accept', 'أفضل سعر وأكبر عدد عربيات', 'ops1');
  ok(acc.bid.status === 'مقبول' && acc.contract.status === 'مسودة', 'القبول فتح عقد مسودة');
  ok(acc.contract.price === 3700 && acc.contract.scope_qty === 6, 'شروط العقد من التقديم المقبول', acc.contract.price + '/' + acc.contract.scope_qty);
  const sent = cp.sendContract(p.id, acc.contract.id, 'ops1');
  ok(sent.status === 'مرسل', 'العقد اتبعت', sent.status);
  const signed = cp.signContract('K1', p.id, acc.contract.id, { name: 'محمود عبد الله', ip: '41.32.1.9' }, 'K1');
  ok(signed.status === 'موقّع', 'العقد اتوقّع', signed.status);
  const acts = audited.map((x) => x.action);
  ok(['contract_plan_bid', 'contract_plan_bid_withdraw', 'contract_plan_bid_accept', 'contract_plan_contract_open', 'contract_plan_contract_send', 'contract_plan_contract_sign'].every((a) => acts.includes(a)),
    'كل خطوة في السيناريو مسجلة في التدقيق', acts.join(','));
  ok(cp.contractsOf(p.id).length === 1, 'عقد واحد على الخطة', String(cp.contractsOf(p.id).length));
}

// ٧) الراوتات: الستاف يفتح ويبعت، العميل يشوف بس
{
  const { cp } = boot();
  const p = active(cp);
  let got = null;
  const st = { res: {}, u: { username: 'ops1' }, b: { party_code: 'K1', kind: 'وكيل', price: 3800 }, send: (res, code, body) => { got = { code, body }; return true; }, nf: (m) => { const e = new Error(m); e.status = 404; throw e; } };
  ok(cp.serveStaff(['contract-plans', String(p.id), 'contracts'], 'POST', st) === true && got.body.status === 'مسودة', 'POST /:id/contracts للستاف');
  const cid = got.body.id;
  got = null;
  ok(cp.serveStaff(['contract-plans', String(p.id), 'contracts', String(cid), 'send'], 'POST', st) === true && got.body.status === 'مرسل', 'POST /:id/contracts/:c/send للستاف');
  const cl = { res: {}, u: { username: 'client1' }, b: {}, send: (res, code, body) => { got = { code, body }; return true; }, nf: (m) => { const e = new Error(m); e.status = 404; throw e; }, forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, context: () => ({ kind: 'client', p: { code: 'C1' } }) };
  got = null;
  ok(cp.serve(['api', 'contract-plans', String(p.id), 'contracts'], 'GET', cl) === true && got.body.contracts.length === 1, 'العميل يشوف عقود خطته');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
