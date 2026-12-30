'use strict';
// CREATE-GUARD-REST — بوابة الإنشاء على المسارات الخارجية/المتبقية.
//   public-api.shipments (مفتاح API لعميل متأخر) · reqquote.order (تحويل عرض مسعّر لطلب).
// عميل متأخر + collect.service_stop_mode = block ⇒ البوابة ترفض قبل أي كتابة.
// على الأب: الاتنين بيعدّوا والطلب بيتعمل — الفحص بيفشل.
//   node test/createguard-rest.named.test.cjs
const crypto = require('node:crypto');
const N = require('./_named')('CREATE-GUARD-REST');
const H = require('./_evharness').boot('cgrest');
(async () => {
  H.ins('parties', { code: 'CR-LATE', name: 'عميل متأخر خارجي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'فرد', national_id: '29001011234513', phone: '01000000961', is_test: 0 });
  H.ins('invoices', { invoice_no: 'INV-CR-1', party_code: 'CR-LATE', party_name: 'عميل متأخر خارجي', issue_date: '2026-01-01', due_date: '2026-02-01', subtotal: 50000, total: 50000, status: 'صادرة', currency: 'جنيه', created_at: '2026-01-01T00:00:00Z' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CR-LATE', kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', created_at: '2026-01-01T00:00:00Z' });
  const RAW = 'CGKEY-' + crypto.randomBytes(6).toString('hex');
  H.ins('api_keys', { name: 'cg-rest', prefix: RAW.slice(0, 8), hash: crypto.createHash('sha256').update(RAW).digest('hex'), side: 'client', party: 'CR-LATE', scopes: JSON.stringify(['write:shipments', 'read:lookups']), rate_limit: 100, status: 'active', created_at: '2026-01-01T00:00:00Z' });
  const uid = H.user('cg_rest', 'portal', { party: 'CR-LATE', perms: JSON.stringify({ owner: true, request: true }) });
  const ck = 'c' + H.sess(uid);
  H.D.bump && H.D.bump();
  const offersOf = () => H.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='CR-LATE'").get().c;
  const before = offersOf();

  // (١) الـAPI الخارجي — مفتاح عميل متأخر
  H.D.setSetting('collect', { service_stop_mode: 'block' });
  const r1 = await H.call('POST', '/api/v1/shipments', { headers: { 'x-api-key': RAW, 'idempotency-key': 'cg-rest-1' }, body: { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20 } });
  N.ok(r1.status !== 200 && /الخدمة|متأخر|موقوف/.test(String(r1.body || '')), 'API خارجي: عميل متأخر مايقدرش يعمل شحنة', r1.status + ' ' + String(r1.body || '').slice(0, 140));
  N.ok(offersOf() === before, 'API خارجي: مفيش صف offers اتكتب', 'before=' + before + ' after=' + offersOf());

  // (٢) عرض سعر مسعّر من البوابة — تحويله لطلب
  H.ins('client_contracts', { party_code: 'CR-LATE', kind: 'quote', status: 'مسعّر', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', price: 9000, price_cur: 'EGP', created_at: '2026-01-01T00:00:00Z' });
  H.D.bump && H.D.bump();
  const qid = (H.db.prepare("SELECT id FROM client_contracts WHERE party_code='CR-LATE' AND kind='quote' ORDER BY id DESC LIMIT 1").get() || {}).id;
  const before2 = offersOf();
  const r2 = await H.call('POST', '/api/portal/quote-req/' + qid + '/order', { cookie: ck, body: { tons: 20 } });
  N.ok(r2.status !== 200 && /الخدمة|متأخر|موقوف/.test(String(r2.body || '')), 'عرض سعر البوابة: عميل متأخر مايقدرش يحوّله طلب', r2.status + ' ' + String(r2.body || '').slice(0, 140));
  N.ok(offersOf() === before2, 'عرض سعر البوابة: مفيش صف offers اتكتب', 'before=' + before2 + ' after=' + offersOf());
  H.D.setSetting('collect', { service_stop_mode: 'warn' });

  N.done();
})();
