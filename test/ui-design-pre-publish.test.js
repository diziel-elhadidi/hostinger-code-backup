'use strict';
// ============================================================================
// test/ui-design-pre-publish.test.js — UI-DESIGN-PRE-PUBLISH (٢٨ ديسمبر ٢٠٢٦)
//   شاشة «قبل النشر»: الباندل مكانش فيه أي أثر لـpre-publish. الشاشة بتقرا من
//   مسارين موجودين (quotes/candidates · offers/:code/price-approve) وبتنشر
//   بالنشر الموجود (POST /api/quotes/publish) — مفيش منطق نشر جديد ومفيش حساب فلوس.
//   التيست بيقيس المسارات الحقيقية اللي الشاشة بتناديها.
//   node test/ui-design-pre-publish.test.js
// ============================================================================
const H = require('./_evharness').boot('pre-publish');
const D = require('../db');
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-PP', name: 'عميل نشر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'SU-PP', name: 'مورد نشر', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-PP', head_plate: 'ص ن ش 1', type: 'نقل', status: 'نشط', approval: 'معتمد', supplier: 'SU-PP' });
  const today = H.D.now().slice(0, 10);
  H.ins('offers', { code: 'OF-PP1', client: 'CL-PP', status: 'جديد', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1, currency: 'EGP' });
  H.ins('offers', { code: 'OF-PP2', client: 'CL-PP', status: 'جديد', approval: 'معتمد', date: today, from_place: '', to_place: '', trucks_needed: 1, currency: 'EGP' });
  H.D.bump();
  const staff = H.sess(H.user('pp_ops', 'operations', {}));

  // ١) موردون جاهزون للنشر
  const r1 = await H.call('GET', '/api/quotes/candidates?offer=OF-PP1', { cookie: staff });
  ok(r1.status === 200, '١) candidates ٢٠٠', r1.status + ' ' + r1.body.slice(0, 140));
  const cd = r1.json || {};
  ok(Number(cd.publishable) >= 1, '١) فيه مورد جاهز للنشر', cd.publishable);
  ok(Array.isArray(cd.suppliers), '١) قايمة الموردين موجودة', (cd.suppliers || []).length);

  // ٢) حالة اعتماد السعر (الشاشة بتقراها من الراوت الموجود)
  const r2 = await H.call('GET', '/api/offers/OF-PP1/price-approve', { cookie: staff });
  ok(r2.status === 200, '٢) price-approve ٢٠٠', r2.status + ' ' + r2.body.slice(0, 140));
  ok(!(((r2.json || {}).state || {}).approved), '٢) السعر لسه مش معتمد', JSON.stringify((r2.json || {}).state || {}));

  // ٣) النشر بالنشر الموجود: بيفشل بسبب اعتماد السعر (نفس بوابة القرار)
  const r3 = await H.call('POST', '/api/quotes/publish', { cookie: staff, body: { offer: 'OF-PP1' } });
  ok(r3.status === 200 || r3.status === 400, '٣) النشر بيرد رد مفهوم', r3.status + ' ' + r3.body.slice(0, 160));
  const of1 = D.db.prepare('SELECT market FROM offers WHERE code=?').get('OF-PP1');
  ok(of1 && String(of1.market || '') === 'نعم', '٣) الطلب بقى منشور على السوق', of1 && of1.market);
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='quote_publish'").get();
  ok(Number(aud.c) >= 1, '٣) النشر اتسجل في التدقيق', aud.c);

  // ٤) طلب من غير مكانين: الشاشة بتقرا ده من نفس الرد
  const r4 = await H.call('GET', '/api/quotes/candidates?offer=OF-PP2', { cookie: staff });
  ok(r4.status === 200, '٤) candidates للطلب الناقص ٢٠٠', r4.status);
  const of2 = (r4.json || {}).offer || {};
  ok(!String(of2.from_place || '').trim() || !String(of2.to_place || '').trim(), '٤) المكانين ناقصين (الشرط اللي الشاشة بتمنع بيه)', JSON.stringify({ f: of2.from_place, t: of2.to_place }));

  // بنيوي (مش دليل سلوك)
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf('quotes/candidates?offer=') > -1, 'بنيوي: الشاشة بتنده candidates', 'candidates');
  ok(APP.indexOf("'/price-approve'") > -1, 'بنيوي: الشاشة بتنده حالة اعتماد السعر', 'price-approve');
  ok(/api\('quotes\/publish'/.test(APP), 'بنيوي: زرار النشر بينادي النشر الموجود', 'publish');
  ok(/k === 'pre-publish' && parts\[1\]/.test(APP), 'بنيوي: الراوت #/pre-publish/:code موصول', 'route');

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
