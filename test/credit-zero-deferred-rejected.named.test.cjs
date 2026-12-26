'use strict';
// CREDIT-ZERO-DEFERRED-REJECTED — قرار محمد ٢٦ ديسمبر ٢٠٢٦ ٥:٣٧ م:
//   «الائتمان صفر + آجل = يترفض، والكاش يعدّي» — على التلات مسارات:
//   (١) قبول الطلب  (٢) إنشاء الطلب (POST)  (٣) تعديل الطلب (PUT).
//
// على HEAD قبل الإصلاح (credit-gate.js كان بيرجّع ok من أول سطر لأي حد ≤ ٠):
//   الوحدة + (١) + (٢) + (٣) حمرا — كلها كانت بتعدّي ٢٠٠.
//   node test/credit-zero-deferred-rejected.named.test.cjs
const N = require('./_named')('CREDIT-ZERO-DEFERRED-REJECTED');
const H = require('./_evharness').boot('named-credit-zero');
(async () => {
  const CG = require('../credit-gate');

  H.ins('parties', { code: 'CZ-0', name: 'عميل ائتمانه صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  H.ins('parties', { code: 'CZ-L', name: 'عميل بحد ٥٠٠٠', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000, is_test: 0 });

  // ---------- (٠) الوحدة: نفس الدالة اللي بتخدم التلات مسارات ----------
  const z = CG.evaluate('CZ-0', 6000, { payTerms: 'آجل بعدد أيام' });
  N.ok(!!z && z.over === true, 'صفر + آجل: evaluate بتحسب تجاوز (البوابة مش معطّلة)', z && JSON.stringify({ over: z.over, limit: z.limit, after: z.after }));
  const zc = CG.evaluate('CZ-0', 6000, { payTerms: 'عند التسليم' });
  N.ok(!!zc && zc.over === false, 'صفر + كاش: مفيش تجاوز', zc && JSON.stringify({ over: zc.over, terms: zc.terms }));
  const l = CG.evaluate('CZ-L', 5010, { payTerms: 'آجل بعدد أيام' });
  N.ok(!!l && l.over === true, 'حد > صفر وتعدّى الحد: تجاوز (السلوك القديم ما اتكسرش)', l && JSON.stringify({ over: l.over, limit: l.limit, after: l.after }));

  const ck = H.sess(H.user('named_zero_boss', 'admin'));
  const base = { from_place: 'القاهرة', to_place: 'طنطا', truck_type: 'تريلا', cargo: 'حديد', trucks_needed: 1, tons: 20,
    calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'uninsured', deliver_by: '2027-12-30', weigh_tol: 0.003, status: 'جديد', date: '2026-12-20', client: 'CZ-0' };

  // ---------- (٢) الإنشاء ----------
  const p1 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000, pay_terms: 'آجل بعدد أيام' }) });
  N.ok(p1.status === 400 && /الحد الائتماني/.test(p1.body), 'إنشاء طلب آجل لعميل ائتمانه صفر = مرفوض', p1.status + ' ' + p1.body.slice(0, 170));
  const p2 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000, pay_terms: 'عند التسليم' }) });
  N.ok(p2.status === 200, 'إنشاء طلب كاش لنفس العميل = بيعدي', p2.status + ' ' + p2.body.slice(0, 170));

  // ---------- (٣) التعديل ----------
  const ofD = 'CZ-DEF';
  const ofC = 'CZ-CASH';
  H.ins('offers', Object.assign({ code: ofD }, base, { price: 5900, pay_terms: 'آجل بعدد أيام' }));
  H.ins('offers', Object.assign({ code: ofC }, base, { price: 5900, pay_terms: 'عند التسليم' }));
  H.D.bump();
  const u1 = await H.call('PUT', '/api/offers/' + ofD, { cookie: ck, body: { price: 6000, price_reason: 'مراجعة سعر' } });
  N.ok(u1.status === 400 && /الحد الائتماني/.test(u1.body), 'تعديل سعر طلب آجل لعميل ائتمانه صفر = مرفوض', u1.status + ' ' + u1.body.slice(0, 170));
  const row = H.db.prepare('SELECT price FROM offers WHERE code=?').get(ofD);
  N.ok(!!row && Number(row.price) === 5900, 'والسعر ما اتغيّرش في القاعدة (لسه ٥٩٠٠)', JSON.stringify(row));
  const u2 = await H.call('PUT', '/api/offers/' + ofC, { cookie: ck, body: { price: 6000, price_reason: 'مراجعة سعر' } });
  N.ok(u2.status === 200, 'تعديل سعر طلب كاش لنفس العميل = بيعدي', u2.status + ' ' + u2.body.slice(0, 170));

  // ---------- (١) القبول ----------
  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', gov: 'القاهرة', lat: 30.0444, lng: 31.2357, active: 1 });
  H.ins('places', { code: 'PL-ASY', name: 'أسيوط', gov: 'أسيوط', lat: 27.1809, lng: 31.1837, active: 1 });
  const accBase = { client: 'CZ-0', status: 'جديد', approval: 'معتمد', client_ok: 'موافق', client_ok_at: new Date().toISOString(),
    price_confirm: 'نعم', price_confirmed_at: new Date().toISOString(), date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط',
    cargo: 'حديد', price: 10000, trucks_needed: 1, currency: 'EGP', deliver_by: '2027-12-30', weigh_tol: 0.003,
    calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 };
  const ofA = 'CZ-ACC-DEF';
  const ofAC = 'CZ-ACC-CASH';
  H.ins('offers', Object.assign({ code: ofA }, accBase, { pay_terms: 'آجل بعدد أيام' }));
  H.ins('offers', Object.assign({ code: ofAC }, accBase, { pay_terms: 'عند التسليم' }));
  H.D.bump();
  await H.call('POST', '/api/offers/' + ofA + '/accept', { cookie: ck, body: { action: 'claim' } });
  const a1 = await H.call('POST', '/api/offers/' + ofA + '/accept', { cookie: ck, body: { action: 'accept' } });
  N.ok(a1.status === 400 && /حد ائتمان|لن يُقبل/.test(a1.body), 'قبول طلب آجل لعميل ائتمانه صفر = مرفوض من غير سبب مكتوب', a1.status + ' ' + a1.body.slice(0, 170));
  const a1b = await H.call('POST', '/api/offers/' + ofA + '/accept', { cookie: ck, body: { action: 'accept', reason: 'استثناء مكتوب للمدير' } });
  N.ok(a1b.status === 200, 'ونفس القبول بسبب مكتوب = بيعدي (الاستثناء المسجل)', a1b.status + ' ' + a1b.body.slice(0, 170));
  await H.call('POST', '/api/offers/' + ofAC + '/accept', { cookie: ck, body: { action: 'claim' } });
  const a2 = await H.call('POST', '/api/offers/' + ofAC + '/accept', { cookie: ck, body: { action: 'accept' } });
  N.ok(a2.status === 200, 'قبول طلب كاش لنفس العميل = بيعدي من غير سبب', a2.status + ' ' + a2.body.slice(0, 170));

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.stack) || e)); N.done(); });
