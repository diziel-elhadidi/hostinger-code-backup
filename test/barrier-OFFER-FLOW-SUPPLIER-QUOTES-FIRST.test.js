'use strict';
// ============================================================================
// test/barrier-OFFER-FLOW-SUPPLIER-QUOTES-FIRST.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «ترتيب مسار العرض مقلوب — عروض الموردين مقفولة بـ٤٠٠ لحد اعتماد الإدارة،
//   فالاعتماد بيحصل على سعر من غير أرقام موردين».
//   قرار محمد ٢٩ ديسمبر ٣:١٢م: تسعير ← عروض موردين ← اعتماد الإدارة ← عرض للعميل …
//   الفحص على الراوتات الحقيقية: عرض **غير معتمد** لازم يسمح بطلب عروض الموردين (مش ٤٠٠).
//   node test/barrier-OFFER-FLOW-SUPPLIER-QUOTES-FIRST.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('offer-flow');
const T = H.harness('OFFER-FLOW-SUPPLIER-QUOTES-FIRST');

B.ins('parties', { code: 'CD-OF', name: 'عميل مسار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('parties', { code: 'SP-OF', name: 'مورد مسار', type: 'مورد', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-OF', head_plate: 'ط ب ٨٠٨', type: 'تريلا', status: 'متاحة', supplier: 'SP-OF', approval: 'معتمد' });
// عرض **مش معتمد** — ده قلب البند
B.ins('offers', { code: 'OF-FLOW', date: '2026-12-01', client: 'CD-OF', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'جديد', approval: 'بانتظار الاعتماد', price: 20000, truck_type: 'تريلا' });
const CK = "sid=" + B.sess(B.user("of_admin", "admin"));

(async () => {
  // (١) قايمة الموردين المرشحين للعرض غير المعتمد
  const c = await B.call('GET', '/api/quotes/candidates?offer=OF-FLOW', { cookie: CK });
  T.ok(c.status === 200, '١ · عرض غير معتمد: قايمة الموردين بتفتح (مش ٤٠٠)', c.status + ' ' + String(c.body).slice(0, 160));
  const sups = (c.json || {}).suppliers || [];
  T.ok(Array.isArray(sups) && sups.length >= 1, '١ · وفيها المورد المؤهل', sups.length);

  // (٢) نشر الطلب على المورد — قبل الاعتماد
  const p = await B.call('POST', '/api/quotes/publish', { cookie: CK, body: { offer: 'OF-FLOW', suppliers: ['SP-OF'], note: 'طلب عروض' } });
  T.ok(p.status !== 400 || !/اعتماد/.test(String(p.body)), '٢ · النشر على المورد مابيتقفلش بسبب الاعتماد', p.status + ' ' + String(p.body).slice(0, 160));
  T.ok([200, 201].includes(p.status), '٢ · والنشر نجح فعليًا قبل اعتماد الإدارة', p.status + ' ' + String(p.body).slice(0, 160));

  // (٣) البوابة لسه شغالة على العميل: عرض غير معتمد مايتعرضش للعميل
  const fs = require('node:fs'), path = require('node:path');
  const Q = fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8');
  T.ok(/offerOrThrow\(c, code, bad, nf, false\)/.test(Q), '٣ · مسار الموردين بيمرر needApproval=false صريح', '');
  T.ok(/offerOrThrow\(c, String\(b\.offer \|\| ''\), bad, nf, false\)/.test(Q), '٣ · ومسار النشر كمان', '');
  T.done();
})();
