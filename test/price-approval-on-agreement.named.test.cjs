'use strict';
// PRICE-APPROVAL-ON-AGREEMENT — بوابة اعتماد السعر على **الانتقال لـ«تم الاتفاق»** بس (قرار محمد ٢٥ ديسمبر ٦:٤٥ م).
//   ١) «تم الاتفاق» من غير اعتماد مدير الحساب ⇒ مرفوض، والحالة ما بتتغيّرش في القاعدة.
//   ٢) بعد الاعتماد (priceapprove.approve) ⇒ مقبول.
//   ٣) حفظ عرض عادي (من غير تغيير الحالة) من غير اعتماد ⇒ مقبول — العرض بيتعمل ويتحفظ عادي.
//   ٤) المناقصات: التحويل بيعمل عروض «جديد» (مش اتفاق ملزم)، ونفس العرض مايعديش لـ«تم الاتفاق» من غير اعتماد.
//
// على الأب قبل البوابة: (١) و(٤) بيفشلوا — العرض بيبقى «تم الاتفاق» من غير اعتماد.
//   node test/price-approval-on-agreement.named.test.cjs
const N = require('./_named')('PRICE-APPROVAL-ON-AGREEMENT');
const H = require('./_evharness').boot('priceappr');
const PA = require('../priceapprove');
const T = require('../tenders');
(async () => {
  H.ins('parties', { code: 'PA-C1', name: 'عميل اعتماد السعر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 100000, is_test: 0 });   // حد ائتماني حقيقي: الفحص ده عن اعتماد السعر مش عن بوابة الائتمان (صفر ائتمان = مقفول بقرار محمد)
  const accId = H.user('pa_acc', 'acc_mgr');
  const salesId = H.user('pa_sales', 'sales');
  const acc = { id: accId, username: 'pa_acc', name: 'pa_acc', role: 'acc_mgr' };
  const sales = { id: salesId, username: 'pa_sales', name: 'pa_sales', role: 'sales' };
  const ck = H.sess(salesId);
  const base = { from_place: 'القاهرة', to_place: 'طنطا', truck_type: 'تريلا', cargo: 'حديد', trucks_needed: 1, tons: 20,
    calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'uninsured', pay_terms: 'كاش', deliver_by: '2027-12-30', weigh_tol: 0.003, date: '2026-12-20' };
  const code = N.codeOf(H.D.insert('offers', Object.assign({}, base, { client: 'PA-C1', price: 4000, status: 'جديد', is_test: 0 }), 'pa_sales'));
  H.D.bump();

  // ٣) الحفظ العادي مفتوح
  const r3 = await H.call('PUT', '/api/offers/' + code, { cookie: ck, body: { cargo: 'أسمنت' } });
  N.ok(r3.status === 200, 'حفظ عرض من غير تغيير الحالة ⇒ مقبول بلا اعتماد', r3.status + ' ' + r3.body.slice(0, 150));

  // ١) الانتقال لـ«تم الاتفاق» من غير اعتماد
  const r1 = await H.call('PUT', '/api/offers/' + code, { cookie: ck, body: { status: 'تم الاتفاق' } });
  N.ok(r1.status === 400 && /موافق/.test(r1.body), '«تم الاتفاق» من غير اعتماد ⇒ مرفوض', r1.status + ' ' + r1.body.slice(0, 170));
  const st1 = H.db.prepare('SELECT status FROM offers WHERE code=?').get(code);
  N.ok(st1 && st1.status !== 'تم الاتفاق', 'الحالة ما اتغيّرتش في القاعدة (لسه مش اتفاق)', JSON.stringify(st1));

  // ٢) بعد الاعتماد
  const ap = PA.approve(code, acc, 'اعتماد اختبار');
  N.ok(!!ap && ap.approved === true, 'الاعتماد اتسجل على السعر الحالي', JSON.stringify(ap));
  const r2 = await H.call('PUT', '/api/offers/' + code, { cookie: ck, body: { status: 'تم الاتفاق' } });
  N.ok(r2.status === 200, 'بعد الاعتماد ⇒ «تم الاتفاق» مقبول', r2.status + ' ' + r2.body.slice(0, 150));

  // ٤) المناقصات
  H.ins('tenders', { is_test: 0, code: 'TN-PA-1', title: 'مناقصة اختبار', issuer_party: 'PA-C1', status: 'فايزة' });
  H.ins('tender_items', { is_test: 0, tender: 'TN-PA-1', seq: 1, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trips: 1, unit_price: 1000, awarded: 1, awarded_price: 1000 });
  H.D.bump();
  const trow = H.db.prepare('SELECT * FROM tenders WHERE code=?').get('TN-PA-1');
  const out = T.convert(trow, {}, sales, (m) => { const e = new Error(m); e.status = 400; return e; });
  const made = (out && out.offers) || [];
  // ٢٨ ديسمبر ٢٠٢٦: العروض المتولّدة من التحويل بتتعمل عبر الكود ⇒ بتتوسم is_test=1 في هارنس .drill،
  // وقراءة المنتج بتفلترها (404). الفيكستشر بيحوّل صفوفه لصفوف إنتاجية قبل القياس.
  {
    const path = require('node:path'), { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
    for (const cc of made) raw.prepare('UPDATE offers SET is_test=0 WHERE code=?').run(cc);
    raw.close();
  }
  const sts = made.map((c) => (H.db.prepare('SELECT status FROM offers WHERE code=?').get(c) || {}).status);
  N.ok(made.length > 0 && sts.every((s) => s === 'جديد'), 'التحويل من مناقصة بيعمل عروض «جديد» — مش اتفاق ملزم', JSON.stringify({ made, sts }));
  const r4 = made.length ? await H.call('PUT', '/api/offers/' + made[0], { cookie: ck, body: { status: 'تم الاتفاق' } }) : { status: 0, body: 'مفيش عرض اتولد' };
  N.ok(r4.status === 400, 'عرض المناقصة كمان: «تم الاتفاق» من غير اعتماد ⇒ مرفوض', r4.status + ' ' + String(r4.body).slice(0, 170));

  N.done();
})();
