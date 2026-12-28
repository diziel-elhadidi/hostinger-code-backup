'use strict';
// قرار محمد ٢٠٢٦-١٢-٢٨ (عبر main): العميل يوقف خطته ويشغّلها تاني من عنده.
//   الراوتس: POST /api/contract-plans/:id/pause · POST /api/contract-plans/:id/resume على serve العميل.
//   الأربعة المطلوبين: يوقف خطته · مايقدرش يوقف خطة حد تاني · التوليد مرفوض وهو موقوف · الاستئناف مبيولّدش.
//   node test/contractplans-client-pause.test.cjs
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
  db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, tax_class TEXT, name_ar TEXT, active INTEGER DEFAULT 1)');
  db.exec("INSERT INTO parties (code,type,tax_class,name_ar) VALUES ('C1','عميل مباشر','شركة','شركة النيل'),('C2','عميل مباشر','شركة','مزرعة الدلتا'),('K1','عميل باطن','مقاول','مقاول الصحراء')");
  const audited = [], offers = [];
  let seq = 0;
  const cp = create({
    db,
    now: () => '2026-12-28T09:00:00.000Z',
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => ({ payment_methods: ['نقدي', 'تحويل بنكي', 'شيك'] }),
    insertOffer: (row) => { offers.push(row); seq += 1; return 'OF-' + seq; },
    guard: () => {},
  });
  cp.ensure();
  return { db, cp, audited, offers };
}

const base = {
  name: 'نقل رمل', entity_kind: 'مصنع', entity_name: 'مصنع النيل', from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 10, qty_unit: 'نقلة', agreed_price: 4000,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [{ due_date: '2027-01-15', amount: 40000, method: 'تحويل بنكي' }],
};
const active = (cp, party) => { const p = cp.create(party || 'C1', base, 'client1'); cp.approve(party || 'C1', p.id, 'staff', 'ops1'); return cp.start(party || 'C1', p.id, 'ops1'); };

// سياق نداء العميل زي ما الراوتر بيبعته
function client(party) {
  const box = { got: null };
  return {
    box,
    c: (b) => ({
      res: {}, u: { username: 'user-' + party }, b: b || {},
      send: (res, code, body) => { box.got = { code, body }; return true; },
      nf: (m) => { const e = new Error(m); e.status = 404; throw e; },
      forbid: (m) => { const e = new Error(m); e.status = 403; throw e; },
      context: () => ({ kind: 'client', p: { code: party } }),
    }),
  };
}

// ١) العميل يوقف خطته
{
  const { cp, audited } = boot();
  const p = active(cp);
  const h = client('C1');
  const handled = cp.serve(['api', 'contract-plans', String(p.id), 'pause'], 'POST', h.c({ reason: 'مشروع المصنع اتأجل شهر' }));
  ok(handled === true && h.box.got.code === 200, 'POST /:id/pause متعامل معاه من العميل', String(handled));
  const v = h.box.got.body;
  ok(v.paused === true, 'الخطة بقت موقوفة', String(v.paused));
  ok(v.pause_reason === 'مشروع المصنع اتأجل شهر', 'سبب الإيقاف محفوظ', v.pause_reason);
  ok(!!v.paused_at, 'تاريخ الإيقاف محفوظ', v.paused_at);
  const a = audited.find((x) => x.action === 'contract_plan_pause');
  ok(a && a.by === 'user-C1', 'الإيقاف مسجل باسم العميل', a && a.by);
}

// ٢) العميل ما يقدرش يوقف خطة حد تاني
{
  const { cp } = boot();
  const other = active(cp, 'C2');
  const h = client('C1');
  throws(() => cp.serve(['api', 'contract-plans', String(other.id), 'pause'], 'POST', h.c({ reason: 'محاولة على خطة غيري' })), 'خطة طرف تاني مش موجودة بالنسبة للعميل (٤٠٤)', 404);
  ok(cp.rowOf('C2', other.id).paused === 0, 'خطة الطرف التاني مااتوقفتش');
}

// ٣) التوليد مرفوض والخطة موقوفة — والاستئناف مبيولّدش حاجة
{
  const { cp, offers } = boot();
  const p = active(cp);
  const g1 = cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');
  ok(offers.length === 2, 'توليد قبل الإيقاف شغال', String(offers.length));
  const h = client('C1');
  cp.serve(['api', 'contract-plans', String(p.id), 'pause'], 'POST', h.c({ reason: 'العميل طلب وقفة' }));
  throws(() => cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1'), 'التوليد مرفوض والخطة موقوفة', 409);
  ok(offers.length === 2, 'مفيش طلب اتولد وهي موقوفة');
  const hr = client('C1');
  const handled = cp.serve(['api', 'contract-plans', String(p.id), 'resume'], 'POST', hr.c());
  ok(handled === true && hr.box.got.code === 200, 'POST /:id/resume متعامل معاه من العميل');
  ok(hr.box.got.body.paused === false && hr.box.got.body.pause_reason === null, 'الاستئناف رجّعها شغالة ونضّف السبب');
  ok(offers.length === 2, 'الاستئناف مبيولّدش أي نقلة عن فترة الوقفة', String(offers.length));
  const g2 = cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1');
  ok(g2.ok && offers.length === 3, 'بعد الاستئناف التوليد رجع شغال', String(offers.length));
  ok(g2.committed === 3, 'العدّاد مااتأثرش بالوقفة', String(g2.committed));
}

// ٤) قواعد الإيقاف نفسها على مسار العميل
{
  const { cp } = boot();
  const p = active(cp);
  const h = client('C1');
  throws(() => cp.serve(['api', 'contract-plans', String(p.id), 'pause'], 'POST', h.c({ reason: 'لا' })), 'سبب الإيقاف القصير مرفوض', 400);
  throws(() => cp.serve(['api', 'contract-plans', String(p.id), 'resume'], 'POST', h.c()), 'استئناف خطة مش موقوفة مرفوض', 409);
  cp.serve(['api', 'contract-plans', String(p.id), 'pause'], 'POST', h.c({ reason: 'وقفة مؤقتة' }));
  throws(() => cp.serve(['api', 'contract-plans', String(p.id), 'pause'], 'POST', h.c({ reason: 'وقفة تانية' })), 'إيقاف خطة موقوفة مرفوض', 409);
}

// ٥) الخطة المسودة ما تتوقفش — الإيقاف على الشغالة بس
{
  const { cp } = boot();
  const draft = cp.create('C1', base, 'client1');
  const h = client('C1');
  throws(() => cp.serve(['api', 'contract-plans', String(draft.id), 'pause'], 'POST', h.c({ reason: 'وقفة على مسودة' })), 'إيقاف مسودة مرفوض', 409);
}

// ٦) العميل مش بيقدر يعتمد التعديل من مسار الإيقاف (الاعتماد لديزل)
{
  const { cp } = boot();
  const p = active(cp);
  const h = client('C1');
  ok(cp.serve(['api', 'contract-plans', String(p.id), 'approve'], 'POST', h.c()) === false, 'راوت الاعتماد مش موجود على مسار العميل');
  ok(cp.serve(['api', 'contract-plans', String(p.id), 'approve-fields'], 'POST', h.c()) === false, 'راوت اعتماد الحقول مش موجود على مسار العميل');
}

// ٧) طرف مش عميل مايستخدمش مسار العميل
{
  const { cp } = boot();
  const p = active(cp);
  const e = { res: {}, u: { username: 'agent1' }, b: {}, send: () => true, nf: (m) => { throw new Error(m); }, forbid: (m) => { const x = new Error(m); x.status = 403; throw x; }, context: () => ({ kind: 'agent', p: { code: 'A1' } }) };
  throws(() => cp.serve(['api', 'contract-plans', String(p.id), 'pause'], 'POST', e), 'الوكيل مايستخدمش مسار العميل', 403);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
