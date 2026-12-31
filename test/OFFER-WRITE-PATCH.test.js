'use strict';
// ============================================================================
// test/OFFER-WRITE-PATCH.test.js — OFFER-WRITE-PATCH-404 (صف ٣١٠٦)
//   «كتابة العرض بترجع 404 — مسار التعديل ناقص».
//   الـCRUD العام كان بيعرف PUT بس؛ PATCH كان بيقع لـ404 «غير موجود» — يعني مسار التعديل
//   مش موجود أصلًا لأي عميل بيستخدم PATCH (التطبيقات بتستخدمه).
//   الفحص: نفس التعديل بـPUT وبـPATCH على عرضين، والاتنين لازم يعدّلوا فعلًا في الداتابيز.
//   node test/OFFER-WRITE-PATCH.test.js
// ============================================================================
process.env.FORCE_TEST_FILTER = '0';
const H = require('./_evharness').boot('ofpatch');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-PT', name: 'عميل التعديل', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000951' });
  const base = { client: 'CL-PT', status: 'جديد', approval: 'معتمد', date: today, price: 9000, currency: 'EGP', pay_terms: 'نقدي', from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 };
  H.ins('offers', Object.assign({ code: 'OF-PU' }, base));
  H.ins('offers', Object.assign({ code: 'OF-PA' }, base));
  H.D.bump();
  const u = H.user('of_admin', 'admin', { email_verified: 1 });
  const ck = H.sess(u);

  const read = (code) => { const q = () => D.db.prepare('SELECT price, notes FROM offers WHERE code=?').get(code); return D.withTest ? D.withTest(q) : q(); };

  // ١) PUT على حقل عادي (ملاحظات) — المسار القديم
  const rPut = await H.call('PUT', '/api/offers/OF-PU', { cookie: ck, body: { notes: 'ملاحظة PUT' } });
  ok(rPut.status === 200, '١) PUT على العرض ⇒ ٢٠٠', rPut.status + ' ' + String(rPut.body).slice(0, 160));
  ok(String((read('OF-PU') || {}).notes || '') === 'ملاحظة PUT', '١) والملاحظة اتغيّرت في الداتابيز', JSON.stringify(read('OF-PU')));

  // ٢) نفس التعديل بـPATCH — ده اللي كان بيرجع 404 «غير موجود»
  const rPatch = await H.call('PATCH', '/api/offers/OF-PA', { cookie: ck, body: { notes: 'ملاحظة PATCH' } });
  ok(rPatch.status === 200, '٢) PATCH على العرض ⇒ ٢٠٠ (كان ٤٠٤ «غير موجود»)', rPatch.status + ' ' + String(rPatch.body).slice(0, 160));
  ok(String((read('OF-PA') || {}).notes || '') === 'ملاحظة PATCH', '٢) والملاحظة اتغيّرت فعلًا بـPATCH', JSON.stringify(read('OF-PA')));

  // ٣) PATCH على السعر: الطلب بيوصل لبوابة الفلوس (٤٠٠ بسبب مكتوب) مش ٤٠٤ — يعني المسار موجود والحارس شغال
  const rPrice = await H.call('PATCH', '/api/offers/OF-PA', { cookie: ck, body: { price: 9700 } });
  ok(rPrice.status !== 404, '٣) PATCH على السعر مابيرجعش ٤٠٤ (المسار موجود)', rPrice.status + ' ' + String(rPrice.body).slice(0, 160));
  ok(/سبب/.test(String(rPrice.body)) || rPrice.status === 200, '٣) وبوابة سبب تعديل السعر بتتكلم (مش ٤٠٤ صامت)', String(rPrice.body).slice(0, 160));

  // ٤) PATCH على عرض مش موجود — الرفض الصح لسه شغال
  const rBad = await H.call('PATCH', '/api/offers/NO-SUCH', { cookie: ck, body: { notes: 'x' } });
  ok(rBad.status === 404, '٤) PATCH على عرض مش موجود ⇒ ٤٠٤', rBad.status);

  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); H.done(null, { pass: checks - fails, fail: fails + 1 }); });
