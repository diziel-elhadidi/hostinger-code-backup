'use strict';
// ============================================================================
// test/uj-client-05-a-bol-delivery.test.js — UJ-CLIENT-05-A
// «إنشاء طلب نقل من بوابة العميل — طريقة تسليم البوليصة (مرشّح يمنع الإطلاق)»
//
// البند بيقول: العميل بيختار طريقة تسليم البوليصة وقت الطلب، والاختيار إجباري —
// من غيره الطلب مايتبعتش. والقيم تلاتة (قرار محمد): ورقية من العميل بعمولة · واتساب · توقيع إلكتروني.
// الاختبار بيتنفّذ على السيرفر الحقيقي (portal/requests) وبيقيس الرفض والقيمة المخزّنة.
//
//   node test/uj-client-05-a-bol-delivery.test.js
// ============================================================================
const H = require('./_evharness').boot('client05a');
const D = H.D;
const PD = require('../poldeliv');

const DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const BODY = {
  from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 4, trucks_needed: 1, deliver_by: DELIVER_BY,
  calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'uninsured',
  from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
  pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', };

(async () => {
  // عزل البند: بوابة «موافقة شروط الدفع عند الطلب» (بند تاني، ٢٨ ديسمبر) بتتقفل هنا
  // عشان الفحص يقيس البوليصة/الأماكن بس — مش حقول جديدة من بنود تانية.
  D.setSetting('pay_terms_accept_mode', 'off');

  H.ins('parties', { code: 'CL-B1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000921', client_class: 'فرد', credit_limit: 0 });
  for (const k of ['بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'CL-B1', kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1, stored: 'test/' + k + '.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const uid = H.user('cl-b1', 'portal', { party: 'CL-B1' });
  const ck = H.sess(uid);
  await H.call('POST', '/api/terms/accept', { cookie: ck, body: { accept: true } });

  // ١) من غير اختيار ⇒ الطلب مايتبعتش
  const r1 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY) });
  H.ok('05-A) طلب بدون طريقة تسليم البوليصة مرفوض', r1.status === 400, r1.status + ' · ' + String(r1.body).slice(0, 200));
  H.ok('05-A) الرفض بيقول إن طريقة التسليم مطلوبة', /تسليم البوليصة/.test(String(r1.body || '')), String(r1.body).slice(0, 200));
  H.ok('05-A) مفيش طلب اتكتب', (D.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='CL-B1'").get() || {}).c === 0, 'written');

  // ٢) القيم التلاتة معروفة والقيمة القديمة بتتحوّل
  H.ok('05-A) القيم التلاتة معتمدة', PD.VALUES.length === 3, JSON.stringify(PD.VALUES));
  H.ok('05-A) القيمة القديمة «أوراق ورقية» بتتحوّل للورقية بعمولة', PD.canon('أوراق ورقية') === PD.PAPER, PD.canon('أوراق ورقية'));

  // ٣) قيمة غلط ⇒ مرفوضة
  const r2 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY, { unload_papers: 'كلام مش من القايمة' }) });
  H.ok('05-A) قيمة مش من القايمة مرفوضة', r2.status === 400, r2.status + ' · ' + String(r2.body).slice(0, 200));

  // ٤) واتساب ⇒ الطلب بيمشي والاختيار بيتخزن
  const r3 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY, { unload_papers: 'تسليم واتساب' }) });
  const code3 = (r3.json || {}).code || null;
  H.ok('05-A) طلب بطريقة «تسليم واتساب» = ٢٠٠', r3.status === 200 && !!code3, r3.status + ' · ' + String(r3.body).slice(0, 200));
  const row3 = code3 ? (D.db.prepare('SELECT unload_papers FROM offers WHERE code=?').get(code3) || {}) : {};
  H.ok('05-A) طريقة التسليم مخزّنة على الطلب', String(row3.unload_papers || '') === PD.WHATSAPP, row3.unload_papers);

  // ٥) توقيع إلكتروني ⇒ بيمشي كمان
  const r4 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY, { to_place: 'طنطا', tons: 3, unload_papers: 'توقيع إلكتروني مجاني' }) });
  const code4 = (r4.json || {}).code || null;
  H.ok('05-A) طلب بطريقة «توقيع إلكتروني» = ٢٠٠', r4.status === 200 && !!code4, r4.status + ' · ' + String(r4.body).slice(0, 200));
  const row4 = code4 ? (D.db.prepare('SELECT unload_papers FROM offers WHERE code=?').get(code4) || {}) : {};
  H.ok('05-A) الاختيار التاني مخزّن صح', String(row4.unload_papers || '') === PD.ESIGN, row4.unload_papers);

  // ٦) الورقية بعمولة: بتطلب عنوان توصيل
  H.ok('05-A) الورقية بعمولة محتاجة عنوان (needs_addr)', PD.needsAddr(PD.PAPER) === true && PD.needsAddr(PD.WHATSAPP) === false, 'needs_addr');
  H.ok('05-A) العمولة مالهاش رقم في الكود — بتتقرا من الإعدادات', !/courier_cost\s*[:=]\s*\d/.test(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'poldeliv.js'), 'utf8')), 'hardcoded fee');

  process.exit(H.done('uj-client-05-a-bol-delivery'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
