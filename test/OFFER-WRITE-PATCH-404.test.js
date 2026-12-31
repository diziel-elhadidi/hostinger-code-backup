'use strict';
// ============================================================================
// test/OFFER-WRITE-PATCH-404.test.js — بند 3106 (ومعاه 3105 PRICE-APPROVE-NO-ROUTE)
// العيب: الكتابة على العرض بـPATCH بترجع ٤٠٤ «غير موجود» — يعني العميل/الموظف بيشوف
//   «العرض مش موجود» وهو موجود، والكتابة بترجع من غير سبب واضح.
// الفحص سلوكي على السيرفر: بنعمل عرض حقيقي وبنحاول نكتب عليه بـPATCH وPUT،
//   وبنقيس الأكواد. ٤٠٤ على موجود = عيب؛ ٤٠٥/٢٠٠ = مقبول.
//   node test/OFFER-WRITE-PATCH-404.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('offerpatch');
const ok = H.ok;

const adminCk = H.sess(H.user('qa-offer-admin', 'admin'));
const clientCode = H.D.insert('parties', { code: 'CL-OF-1', name: 'عميل عرض', type: 'عميل مباشر', status: 'نشط', is_test: 0 }, 'test');
H.D.insert('offers', { code: 'OF-W-1', client: clientCode, price: 5000, status: 'مسودة', pay_terms: 'كاش', is_test: 0 }, 'test');

(async () => {
  const get = await H.call('GET', '/api/offers/OF-W-1', { cookie: adminCk });
  ok(get.status === 200, 'العرض موجود فعلًا (GET ٢٠٠) — الأساس اللي هنقيس عليه', get.status);

  const patch = await H.call('PATCH', '/api/offers/OF-W-1', { cookie: adminCk, body: { note: 'تعديل' } });
  ok(patch.status !== 404, 'PATCH على عرض موجود مايرجعش ٤٠٤ «غير موجود»', JSON.stringify({ status: patch.status, error: patch.json && patch.json.error }));

  const put = await H.call('PUT', '/api/offers/OF-W-1', { cookie: adminCk, body: { note: 'تعديل' } });
  ok(put.status === 200 || put.status === 400, 'PUT (المسار الرسمي) بيرد ٢٠٠ أو ٤٠٠ بسبب واضح — مش ٤٠٤', JSON.stringify({ status: put.status, error: put.json && put.json.error }));

  H.done();
})();
