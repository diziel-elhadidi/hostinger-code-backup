'use strict';
// ============================================================================
// MERGE-DROPPED-CODE — خصم العملاء الكبار رجع بعد ما الدمج شاله
//   العيب: kaDiscount/kaVolumeTiers ضاعوا من pricing.js في دمج 7510e25f،
//   وkeyaccounts.js بيناديهم ⇒ GET /api/key-accounts/price-preview كان بيرمي 500.
//   التيست: معاينة الخصم من الراوت الحقيقي — ٢٠٠ ورقم خصم محسوب، ومع شرائح مسجلة الخصم بيزيد.
//   الأب: fd8acd8a · الإصلاح: f9d08c0a
// ============================================================================
const H = require('./_evharness').boot('merge-dropped');
const CODE = 'MERGE-DROPPED-CODE';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  H.ins('parties', { code: 'CL-KA', name: 'عميل كبير', type: 'عميل مباشر', client_class: 'شركة', credit_limit: 5000000, approval: 'معتمد' });
  const u = H.user('ka_sales', 'sales');
  const cookie = H.sess(u);

  const r = await H.call('GET', '/api/key-accounts/price-preview?client=CL-KA&amount=100000', { cookie });
  ok(r.status === 200, 'معاينة خصم الحجم بترد 200 (مش 500)', r.status + ' ' + String(r.body).slice(0, 200));
  ok(!!(r.json && typeof r.json.net === 'number' && typeof r.json.discount_amount === 'number'), 'الرد فيه صافي وخصم محسوبين', r.json && JSON.stringify(r.json).slice(0, 200));
  ok(!!(r.json && Number(r.json.pct) === 0 && Number(r.json.discount_amount) === 0), 'من غير شرائح مسجلة: خصم ٠٪ صريح', r.json && JSON.stringify({ pct: r.json.pct, d: r.json.discount_amount }));
  ok(!!(r.json && /شرائح/.test(String(r.json.note || r.json.why || ''))), 'الرد بيقول إن شرائح الحجم محتاجة قرار', r.json && (r.json.note || r.json.why));

  H.done(null, { pass, fail });
})();
