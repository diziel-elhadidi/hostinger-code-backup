'use strict';
// ============================================================================
// UJ-PLAN-14 — الطلب المعمول من الخطة مربوط بيها، وطريقة السداد بتتحسب على السيرفر بس.
//   ٢٦ ديسمبر ٢٠٢٦ (قرار محمد، رسالة 266359115): «الشرط يتحسب على السيرفر بس:
//   شروط الشركة، وبعدين شروط المشروع، وإلا كاش. واللي العميل بيبعته يتشال.»
//   الحالة اللي كانت بتعدّي قبل الإصلاح: عميل حده صفر يبعت pay_terms=كاش على خطة آجل.
//   node test/uj-plan-14.named.test.cjs
// ============================================================================
const { N, H, api, create, show } = require('./_planapi')('UJ-PLAN-14');

(async () => {
  // (١) الربط: الطلب المعمول من الخطة بياخد plan_id
  const a = await create();
  const o = await api('POST', '/' + a.id + '/order', { pay_terms: 'عند التسليم' });
  const row = o.json && o.json.offer ? H.db.prepare('SELECT plan_id, pay_terms FROM offers WHERE code=?').get(o.json.offer) : null;
  N.ok(o.status === 200 && row && +row.plan_id === a.id, 'عمود plan_id على الطلب = رقم الخطة', show(o));

  // (٢) شروط الشركة آجل + عميل حده صفر + العميل بيبعت «كاش» ⇒ لازم يترفض.
  H.D.setSetting('defaults', { pay_terms: 'آجل بعدد أيام', project_terms: { pay_terms: 'آجل بعدد أيام', credit_days: 30 } });
  const b = await create();
  const z = await api('POST', '/' + b.id + '/order', { pay_terms: 'كاش' });
  N.ok(z.status === 409, 'عميل حده صفر بيبعت «كاش» على شروط آجل ⇒ ٤٠٩ (الجسم مالوش صوت)', show(z));
  N.ok(!(z.json && z.json.offer), 'الطلب اترفض فعلًا — مفيش عرض اتسجل', show(z));

  // (٣) شروط الشركة فوري + العميل بيبعت «آجل» ⇒ يعدّي (الجسم مابيفرضش آجل كمان)
  H.D.setSetting('defaults', { pay_terms: 'فوري', project_terms: { pay_terms: 'فوري', credit_days: 0 } });
  const c = await create();
  const y = await api('POST', '/' + c.id + '/order', { pay_terms: 'آجل' });
  const yrow = y.json && y.json.offer ? H.db.prepare('SELECT plan_id, pay_terms FROM offers WHERE code=?').get(y.json.offer) : null;
  N.ok(y.status === 200 && yrow && +yrow.plan_id === c.id, 'شروط الشركة فوري ⇒ بيعدّي مهما كتب العميل', show(y));
  N.ok(yrow && String(yrow.pay_terms) !== 'آجل', 'طريقة السداد على العرض جاية من السيرفر مش من جسم الطلب', yrow && String(yrow.pay_terms));


  // (٤) شروط شركة العميل نفسها بتغلب الشرط العام: عقد العميل آجل + الإعدادات فوري ⇒ يترفض
  H.D.setSetting('defaults', { pay_terms: 'فوري', project_terms: { pay_terms: 'فوري', credit_days: 0 } });
  H.ins('client_contracts', { party_code: 'CD-P1', code: 'CC-1', kind: 'عقد', status: 'نشط', name: 'عقد العميل', created_at: H.D.now() });
  H.D.db.prepare("UPDATE client_contracts SET pay_terms='credit' WHERE id=(SELECT MAX(id) FROM client_contracts WHERE party_code='CD-P1')").run();
  const d = await create();
  const w = await api('POST', '/' + d.id + '/order', { pay_terms: 'كاش' });
  N.ok(w.status === 409, 'شروط شركة العميل (آجل) بتغلب الشرط العام (فوري) ⇒ ٤٠٩', show(w));

  N.done();
})();
