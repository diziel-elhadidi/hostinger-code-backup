'use strict';
// ============================================================================
// UJ-PRICE-10 — نشر الطلب للموردين وطلب العروض: المبيعات تجهّز وتنشر،
//   وتسجيل رد المورد للأدمن والتنفيذي والتشغيل بس (قرار محمد ٢٢ ديسمبر).
//   العيب: المبيعات كانت بتسجّل رد المورد بالنيابة عنه.
//   التيست: نفس الرد من المبيعات = 403، ومن التشغيل = 200 والرد بيتسجل.
//   الأب: a986c37b · الإصلاح: d3ba20b9
// ============================================================================
const H = require('./_evharness').boot('uj-price-10');
const CODE = 'UJ-PRICE-10';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  H.ins('parties', { code: 'CL-Q10', name: 'عميل العرض', type: 'عميل مباشر', tax_class: 'شركة', approval: 'معتمد', status: 'نشط' });
  H.ins('parties', { code: 'SP-Q10', name: 'مورد العرض', type: 'مورد', approval: 'معتمد', status: 'نشط' });
  H.ins('offers', { code: 'OF-Q10', client: 'CL-Q10', status: 'معروض', market: 'نعم', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', tons: 30, trucks_needed: 2, from_place: 'القاهرة', to_place: 'أسيوط' });
  const now = new Date().toISOString();
  H.ins('supplier_quotes', { code: 'SQ-Q10', offer: 'OF-Q10', supplier: 'SP-Q10', status: 'بانتظار الرد', requested_at: now, deadline: '2026-12-30' });

  const sales = H.sess(H.user('q10_sales', 'sales'));
  const ops = H.sess(H.user('q10_ops', 'operations'));
  const body = { price: 1200, basis: 'للنقلة', trucks: 2, via: 'أخرى' };

  const a = await H.call('POST', '/api/quotes/SQ-Q10/reply', { cookie: sales, body });
  ok(a.status === 403, 'المبيعات مش بتسجّل رد المورد (403)', a.status + ' ' + String(a.body).slice(0, 160));
  const still = D.db.prepare("SELECT status FROM supplier_quotes WHERE code='SQ-Q10'").get();
  ok(!!still && still.status === 'بانتظار الرد', 'الرد ماتسجلش من المبيعات', still && still.status);

  const b = await H.call('POST', '/api/quotes/SQ-Q10/reply', { cookie: ops, body });
  ok(b.status === 200, 'التشغيل بيسجّل الرد (200)', b.status + ' ' + String(b.body).slice(0, 200));
  const after = D.db.prepare("SELECT status, price FROM supplier_quotes WHERE code='SQ-Q10'").get();
  ok(!!after && after.status === 'تم الرد' && Number(after.price) === 1200, 'الرد اتسجل بالسعر على العرض', after && JSON.stringify(after));

  H.done(null, { pass, fail });
})();
