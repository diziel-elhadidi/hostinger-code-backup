'use strict';
// ============================================================================
// UJ-PLAN-1 — إنشاء خطة نقل في حساب العميل (إعادة إثبات بدليل جديد)
//   الشيت: صف ٢٢٩ · الدور: عميل · الحالة السابقة: «مقفول — دليل قديم مش متحقق».
//
//   بنثبت على السيرفر الحقيقي (نفس راوت البوابة /api/portal/plans):
//     ١) العميل ينشئ خطة من حسابه ⇒ ٢٠٠ + خطة محفوظة باسمه وبالحقول اللي بعتها.
//     ٢) الخطة بتظهر في قايمة خططه، ومش بتظهر لحساب عميل تاني.
//     ٣) حساب طرف مش عميل ⇒ ٤٠٣، وبدون تسجيل دخول ⇒ ٤٠١.
//     ٤) الإنشاء مسجّل في التدقيق.
//
// التشغيل: node test/uj-plan-1-client-create.test.js
// ============================================================================
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-1');

(async () => {
  // ١) الإنشاء من حساب العميل
  const p = await create();
  N.ok(p.id > 0, 'الخطة أخدت رقم', show({ body: JSON.stringify(p) }));
  N.ok(String(p.from_place || '') === PLAN.from_place && String(p.to_place || '') === PLAN.to_place, 'الوجهة والجهة محفوظين زي ما العميل كتبهم', JSON.stringify({ f: p.from_place, t: p.to_place }));
  N.ok(Number(p.tons) === PLAN.tons && String(p.truck_type || '') === PLAN.truck_type, 'الحمولة ونوع العربية محفوظين', JSON.stringify({ tons: p.tons, tt: p.truck_type }));
  const owner = H.D.db.prepare('SELECT party_code,created_by FROM transport_plans WHERE id=?').get(p.id) || {};
  N.ok(String(owner.party_code || '') === 'CD-P1', 'الخطة مربوطة بحساب العميل اللي أنشأها', JSON.stringify(owner));

  // ٢) بتظهر في قايمة خططه
  const l = await api('GET', '');
  const ids = ((l.json || {}).plans || []).map((x) => x.id);
  N.ok(l.status === 200 && ids.includes(p.id), 'الخطة ظاهرة في قايمة خطط العميل', show(l));

  // عميل تاني مايشوفهاش
  H.ins('parties', { code: 'CD-P2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  const ck2 = 'c' + H.sess(H.user('plan_other', 'portal', { party: 'CD-P2', perms: JSON.stringify({ owner: true, request: true }) }));
  const l2 = await H.call('GET', '/api/portal/plans', { cookie: ck2, headers: {} });
  const ids2 = ((l2.json || {}).plans || []).map((x) => x.id);
  N.ok(l2.status === 200 && !ids2.includes(p.id), 'خطة عميل تاني مش ظاهرة لحساب مش بتاعه', show(l2));

  // ٣) الحدود: طرف مش عميل ⇒ ٤٠٣، وبدون جلسة ⇒ ٤٠١
  H.ins('parties', { code: 'SP-P1', name: 'مورد', type: 'مورد', status: 'نشط' });
  const ckS = 'c' + H.sess(H.user('plan_supplier', 'portal', { party: 'SP-P1', perms: JSON.stringify({ owner: true }) }));
  const sup = await H.call('POST', '/api/portal/plans', { cookie: ckS, body: PLAN, headers: { 'content-length': String(Buffer.byteLength(JSON.stringify(PLAN))) } });
  N.ok(sup.status === 403, 'حساب مورد مابيعملش خطة نقل ⇒ ٤٠٣', show(sup));
  const anon = await H.call('POST', '/api/portal/plans', { body: PLAN, headers: { 'content-length': String(Buffer.byteLength(JSON.stringify(PLAN))) } });
  N.ok(anon.status === 401, 'بدون تسجيل دخول ⇒ ٤٠١', show(anon));

  // ٤) التدقيق
  const aud = H.D.db.prepare("SELECT COUNT(*) c FROM audit WHERE entity='transport_plans' AND action LIKE '%plan%'").get().c;
  N.ok(aud >= 1, 'الإنشاء مسجّل في التدقيق', aud);

  N.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
