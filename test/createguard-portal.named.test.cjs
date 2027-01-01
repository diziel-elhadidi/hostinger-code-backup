'use strict';
// CREATE-GUARD-PORTAL — بوابة الإنشاء على مسارات البوابة (SERVICE-STOP-NOT-ON-ALL-CREATION-PATHS).
// المسارات: portal.request_submit (حفظ جديد + تعديل مسودة) · portal.contract_order (اطلب نقلة من عقد متسعّر).
//   عميل متأخر + collect.service_stop_mode = block ⇒ البوابة لازم ترفض قبل أي كتابة (٤٠٠).
//   عميل ائتمانه صفر ومش متأخر ⇒ يعدّي (ضابط: البوابة مش بتقفل الجداد).
// على الأب (قبل التوصيل): الطلب بيتعمل عادي والرد ٢٠٠ — الفحص بيفشل.
//   node test/createguard-portal.named.test.cjs
const N = require('./_named')('CREATE-GUARD-PORTAL');
const H = require('./_evharness').boot('cgportal');
(async () => {
  H.ins('parties', { code: 'CP-LATE', name: 'عميل بوابة متأخر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'فرد', national_id: '29001011234511', phone: '01000000951', is_test: 0 });
  H.ins('invoices', { is_test: 0, invoice_no: 'INV-CP-1', party_code: 'CP-LATE', party_name: 'عميل بوابة متأخر', issue_date: '2026-01-01', due_date: '2026-02-01', subtotal: 50000, total: 50000, status: 'صادرة', currency: 'جنيه', created_at: '2026-01-01T00:00:00Z' });
  H.ins('parties', { code: 'CP-ZERO', name: 'عميل بوابة صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'فرد', national_id: '29001011234512', phone: '01000000952', is_test: 0 });
  H.ins('attachments', { is_test: 0, entity: 'parties', ref_code: 'CP-LATE', kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', created_at: '2026-01-01T00:00:00Z' });
  H.ins('attachments', { is_test: 0, entity: 'parties', ref_code: 'CP-ZERO', kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', created_at: '2026-01-01T00:00:00Z' });
  const uidLate = H.user('cg_portal_late', 'portal', { party: 'CP-LATE', perms: JSON.stringify({ owner: true, request: true }) });
  const uidZero = H.user('cg_portal_zero', 'portal', { party: 'CP-ZERO', perms: JSON.stringify({ owner: true, request: true }) });
  const ckLate = 'c' + H.sess(uidLate), ckZero = 'c' + H.sess(uidZero);
  H.D.bump && H.D.bump();

  // ٢٨ ديسمبر ٢٠٢٦: حقل «القيمة المعلنة للبضاعة» بقى إجباري على كل طلب (APP-CARGO-VALUE-FIELD، portal.js:2296)
  const FULL = { price_accepted: true, cargo_value: 250000, from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا', cargo: 'حديد', deliver_by: '2027-12-30', from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.9, calc: 'بالوزن (طن)', ins_type: 'uninsured', pay_terms: 'فوري', need_waybill: 'لا', unit: 'طن', unload_papers: 'تسليم واتساب', weight_kg: 20000 };

  // (١) حفظ طلب جديد — عميل متأخر، وضع block
  H.D.setSetting('collect', { service_stop_mode: 'block' });
  const r1 = await H.call('POST', '/api/portal/requests', { cookie: ckLate, body: Object.assign({}, FULL) });
  N.ok(r1.status === 400 && /الخدمة|متأخر|موقوف/.test(String(r1.body || '')), 'بوابة: عميل متأخر مايقدرش يعمل طلب جديد', r1.status + ' ' + String(r1.body || '').slice(0, 140));

  // (٢) تعديل مسودة — نفس العميل المتأخر
  // ٢٨ ديسمبر ٢٠٢٦: D.insert بيرجّع الصف مش الكود — المسار بقى بياخد الكود نفسه فكان بيروح لـ/requests/[object Object] ⇒ ٤٠٤
  H.ins('offers', { code: 'DR-CP-1', client: 'CP-LATE', status: 'مسودة', date: '2026-12-22', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, is_test: 0 });
  const draftCode = 'DR-CP-1';
  const r2 = await H.call('PUT', '/api/portal/requests/' + draftCode, { cookie: ckLate, body: Object.assign({}, FULL, { code: draftCode }) });
  N.ok(r2.status === 400 && /الخدمة|متأخر|موقوف/.test(String(r2.body || '')), 'بوابة: عميل متأخر مايقدرش يعدّل مسودة ويحوّلها طلب', r2.status + ' ' + String(r2.body || '').slice(0, 140));

  // (٣) اطلب نقلة من عقد متسعّر
  H.ins('client_contracts', { party_code: 'CP-LATE', kind: 'open', status: 'متسعّر', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', price: 9000, trucks_count: 1, created_at: '2026-01-01T00:00:00Z' });
  const cid = (H.db.prepare("SELECT id FROM client_contracts WHERE party_code='CP-LATE' ORDER BY id DESC LIMIT 1").get() || {}).id;
  H.D.bump && H.D.bump();
  const r3 = await H.call('POST', '/api/portal/contracts/' + cid + '/order', { cookie: ckLate, body: { tons: 20 } });
  N.ok(r3.status === 400 && /الخدمة|متأخر|موقوف/.test(String(r3.body || '')), 'بوابة: عميل متأخر مايقدرش يطلب نقلة من عقد', r3.status + ' ' + String(r3.body || '').slice(0, 140));

  // (٤) ضابط: عميل ائتمانه صفر ومش متأخر ⇒ الطلب يعدّي
  const r4 = await H.call('POST', '/api/portal/requests', { cookie: ckZero, body: Object.assign({}, FULL) });
  N.ok(r4.status === 200 && r4.json && r4.json.code, 'بوابة: عميل ائتمانه صفر (مش متأخر) ⇒ الطلب عدّى', r4.status + ' ' + String(r4.body || '').slice(0, 140));
  H.D.setSetting('collect', { service_stop_mode: 'warn' });

  N.done();
})();
