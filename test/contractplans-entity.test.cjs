// ITEM: PLAN-ENTITY-SCOPE
'use strict';
// بند «حصر الكامل للكيان» — قرار محمد ٢٠٢٦-١٢-٢٨:
//   الخطة حصر كامل عند مصنع أو مزرعة أو أي كيان. الكيان (نوعه واسمه ووصفه) بيتحفظ مع الخطة،
//   وإجباري للخطط **الجديدة** بس — الخطة القديمة اللي من غير كيان ماتتقفلش ومااتوقفتش عن الاعتماد.
//   node test/contractplans-entity.test.cjs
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
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('C2','عميل مباشر','مزرعة الدلتا'),('K1','عميل باطن','مقاول الصحراء')");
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
  name: 'نقل رمل — ٥٠ نقلة', from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 50, qty_unit: 'نقلة', agreed_price: 4200,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [{ due_date: '2027-01-15', amount: 210000, method: 'تحويل بنكي' }],
};
const withEntity = (extra) => Object.assign({}, base, { entity_kind: 'مصنع', entity_name: 'مصنع النيل للأسمنت' }, extra || {});

// ١) الكيان إجباري للخطة الجديدة (الافتراضي شغال)
{
  const { cp } = boot();
  throws(() => cp.create('C1', base, 'client1'), 'خطة جديدة من غير كيان مرفوضة', 400);
  throws(() => cp.create('C1', Object.assign({}, base, { entity_kind: 'مخبز' }), 'client1'), 'نوع كيان مش معروف مرفوض', 400);
  const p = cp.create('C1', withEntity(), 'client1');
  ok(p.entity.kind === 'مصنع' && p.entity.name === 'مصنع النيل للأسمنت', 'الكيان اتحفظ واسمه ظاهر', JSON.stringify(p.entity));
  ok(cp.ENTITY_KINDS.join(',') === 'مصنع,مزرعة,غير ذلك', 'أنواع الكيان التلاتة', cp.ENTITY_KINDS.join(','));
}

// ٢) المفتاح مقفول = الكيان اختياري (مسار الاستثناء)
{
  const { cp } = boot({ plan_entity_required: false });
  const p = cp.create('C1', base, 'client1');
  ok(p.entity.kind === null, 'مفتاح مقفول: خطة من غير كيان بتتعمل');
  const q = cp.create('C1', withEntity({ entity_kind: 'مزرعة' }), 'client1');
  ok(q.entity.kind === 'مزرعة', 'وبتقبل الكيان لو اتبعت برضه');
}

// ٣) وصف الكيان الحر (JSON) بيتحفظ ويرجع كامل
{
  const { cp } = boot();
  const profile = { خطوط_الإنتاج: 3, المساحة: '١٢ فدان', المحصول: 'طماطم', ملاحظات: 'موسم شتوي' };
  const p = cp.create('C1', withEntity({ entity_kind: 'مزرعة', entity_name: 'مزرعة الدلتا', entity_ref: 'حصر-٢٠٢٧/١', entity_profile: profile }), 'client1');
  ok(p.entity.profile && p.entity.profile['خطوط_الإنتاج'] === 3 && p.entity.profile['المحصول'] === 'طماطم', 'الوصف الكامل رجع زي ما اتكتب', JSON.stringify(p.entity.profile));
  ok(p.entity.ref === 'حصر-٢٠٢٧/١', 'رقم مستند الحصر محفوظ', p.entity.ref);
  throws(() => cp.create('C1', withEntity({ entity_profile: 'كلام' }), 'client1'), 'وصف مش كائن مرفوض', 400);
}

// ٤) تعديل الكيان قبل الاعتماد — من غير إصدار جديد
{
  const { cp, audited } = boot();
  const p = cp.create('C1', withEntity(), 'client1');
  const v = cp.setEntity('C1', p.id, { name: 'مصنع النيل — الخط الجديد' }, 'client1');
  ok(v.entity.name === 'مصنع النيل — الخط الجديد', 'الاسم الجديد اتحفظ');
  ok(v.version === 1, 'قبل الاعتماد مفيش إصدار جديد', String(v.version));
  ok(cp.versionsOf('C1', p.id).length === 0, 'مفيش لقطة اتاخدت');
  ok(audited.some((x) => x.action === 'contract_plan_entity'), 'التعديل اتسجل في التدقيق');
}

// ٥) تعديل الكيان بعد الاعتماد — إصدار جديد بلقطة، والاعتماد ما بيتشالش
{
  const { cp } = boot();
  const p = cp.create('C1', withEntity(), 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  const before = cp.rowOf('C1', p.id);
  const v = cp.setEntity('C1', p.id, { entity_kind: 'غير ذلك', name: 'محطة تجميع', profile: { سعة: '٢٠ نقلة/يوم' } }, 'ops1');
  ok(v.version === 2, 'الإصدار بقى ٢', String(v.version));
  ok(v.approved_by === before.approved_by && v.approved_at === before.approved_at, 'الاعتماد مااتشالش');
  ok(v.pending_approval.length === 0, 'الكيان مش من حقول الاعتماد الجوهري — مفيش حقل مستني', JSON.stringify(v.pending_approval));
  const vs = cp.versionsOf('C1', p.id);
  ok(vs.length === 1 && vs[0].version === 1, 'لقطة الإصدار القديم اتحفظت', String(vs.length));
  ok(String(vs[0].reason).includes('الكيان'), 'سبب اللقطة مكتوب', vs[0].reason);
  ok(vs[0].snapshot.plan.entity_kind === 'مصنع', 'اللقطة فيها الكيان القديم', String(vs[0].snapshot.plan.entity_kind));
  // وبيفضل يولّد على طول — الكيان مش بيقفل التوليد
  cp.start('C1', p.id, 'ops1');
  const g = cp.generate('C1', p.id, { count: 1, date: '2027-02-01' }, 'ops1');
  ok(g.ok && g.version === 2, 'التوليد شغال على الإصدار الجديد', String(g.version));
}

// ٦) رفض التعديل الفاضي وتعديل خطة طرف تاني
{
  const { cp } = boot();
  const p = cp.create('C1', withEntity(), 'client1');
  throws(() => cp.setEntity('C1', p.id, { name: 'مصنع النيل للأسمنت' }, 'client1'), 'تعديل من غير تغيير مرفوض', 400);
  throws(() => cp.setEntity('C2', p.id, { name: 'محاولة' }, 'C2'), 'خطة طرف تاني مش موجودة', 404);
  throws(() => cp.setEntity('C1', 999, { name: 'x' }, 'C1'), 'خطة مش موجودة ٤٠٤', 404);
}

// ٧) الخطة القديمة اللي من غير كيان: بتتعمد عادي (الفحص في الإنشاء بس)
{
  const { db, cp } = boot();
  const at = '2026-12-01T09:00:00Z';
  db.prepare(`INSERT INTO contract_plans (party_code,name,contractor,from_place,to_place,cargo,truck_type,total_qty,qty_unit,agreed_price,price_unit,cur,
    start_date,end_date,status,version,paused,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`)
    .run('C1', 'خطة قديمة', 'K1', 'الصالحية الجديدة', 'العاشر من رمضان', 'رمل', 'تريلا فرش', 10, 'نقلة', 4000, 'نقلة', 'EGP', '2027-01-01', '2027-03-31', 'مسودة', 1, at, at);
  db.prepare('INSERT INTO contract_plan_schedule (plan_id,seq,due_date,amount,method,paid,created_at) VALUES (1,1,?,?,?,0,?)').run('2027-01-15', 40000, 'تحويل بنكي', at);
  const old = db.prepare('SELECT * FROM contract_plans WHERE id=1').get();
  ok(old.entity_kind === null, 'الخطة القديمة من غير كيان');
  const ap = cp.approve('C1', 1, 'staff', 'ops1');
  ok(ap.status === 'معتمدة', 'الخطة القديمة بتتعمد من غير كيان', ap.status);
  const st = cp.start('C1', 1, 'ops1');
  ok(st.status === 'شغالة', 'وبتشتغل عادي', st.status);
  const g = cp.generate('C1', 1, { count: 1, date: '2027-02-01' }, 'ops1');
  ok(g.ok, 'وبتولّد نقلات عادي');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
