'use strict';
// COLLECT-BLOCKREASON-MISSING — طلب لعميل متأخر لازم يترفض: server.js بينادي collect.blockReason. إصلاح bdb17cca.
const N = require('./_named')('COLLECT-BLOCKREASON-MISSING');
const H = require('./_evharness').boot('blockreason');
(async () => {
  require('../invoices');
  H.D.setSetting('collect', { service_stop_mode: 'block' });
  const cl = N.codeOf(H.D.insert('parties', { name: 'عميل متأخر', type: 'عميل مباشر', status: 'نشط', is_test: 0 }, 'test'));
  H.ins('invoices', { is_test: 0, invoice_no: 'INV-LATE-1', party_code: cl, party_name: 'عميل متأخر', issue_date: '2026-01-01', due_date: '2026-02-01', subtotal: 50000, total: 50000, status: 'صادرة', currency: 'جنيه', created_at: '2026-01-01T00:00:00Z' });
  H.D.bump();
  const ck = H.sess(H.user('boss', 'admin'));
  const offer = N.codeOf(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'جديد', date: '2026-12-20', cargo: 'حديد', tons: 20, qty_plan: 20, is_test: 0 }, 'test'));
  H.D.bump();
  const r = await H.call('PUT', '/api/offers/' + offer, { cookie: ck, body: { cargo: 'أسمنت' } });
  N.ok(r.status === 400 && /موقوف عن الطلبات الجديدة/.test(r.body), 'حفظ طلب لعميل متأخر بيترفض «موقوف عن الطلبات الجديدة»', r.status + ' ' + r.body.slice(0, 160));
  N.done();
})();
