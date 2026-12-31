'use strict';
// ============================================================================
// test/tg-05-offer-alert-wired.test.js — TG-05 (تنبيه غرفة التحكم على طلب جديد)
//   العيب: ops/offeralert.js كان موجود ومكتوب، ومحدش بيناديه من مسار إنشاء الطلب
//   في server.js — فالطلب الجديد كان بياخد مهمة + إشعار جرس جوه التطبيق بس،
//   ومفيش تنبيه تليجرام، فيقعد ساعات من غير ما حد في التشغيل يشوفه.
//   الإصلاح: server.js بينادي notifyNewOffer جوه createOffer (تقريري: فشل التنبيه
//   مايوقفش حفظ الطلب). التيست بيثبت النداء بيحصل فعلًا + إن الفشل مش بيكسر الحفظ.
//   node test/tg-05-offer-alert-wired.test.js
// ============================================================================
const H = require('./_evharness').boot('tg05wire');
const D = H.D;
const OA = require('../ops/offeralert');
const orig = OA.notifyNewOffer;

(async () => {
  const uid = H.user('adm-tg05', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'CL-TG5', name: 'عميل تنبيه', type: 'عميل مباشر', tax_class: 'شركة' });

  const base = { pay_terms: 'immediate', pay_method: 'كاش', client: 'CL-TG5', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 20, trucks_needed: 1, deliver_by: '2027-02-01', weigh_tol: 0.003, start_date: '2026-12-25', calc: 'بالوزن (طن)', unit: 'طن' };   // شروط السداد إجبارية من ٣١ ديسمبر (بند 2241)
  const post = (body) => H.call('POST', '/api/offers', { cookie, body });
  const codeOf = (r) => (r.json && (r.json.code || (r.json.row && r.json.row.code) || (r.json.offer && r.json.offer.code))) || null;

  // ١) النداء بيحصل: نستبدل الدالة ونتأكد إنها اتندهت بكود الطلب
  let calls = [];
  OA.notifyNewOffer = (o) => { calls.push(o || {}); return Promise.resolve({ sent: false, reason: 'stub' }); };
  const r1 = await post(Object.assign({}, base));
  const c1 = codeOf(r1);
  H.ok('١) إنشاء الطلب نجح', r1.status === 200 || r1.status === 201, r1.status + ' · ' + String(r1.body).slice(0, 200));
  H.ok('١) الطلب له كود', !!c1, String(r1.body).slice(0, 200));
  H.ok('١) notifyNewOffer اتنده مرة واحدة', calls.length === 1, 'مرات النداء: ' + calls.length);
  H.ok('١) النداء اتبعت بكود الطلب اللي اتسجل', !!(calls[0] && String(calls[0].code) === String(c1)), 'كود النداء: ' + (calls[0] && calls[0].code) + ' · كود الطلب: ' + c1);
  H.ok('١) النداء اتبعت بصف الطلب', !!(calls[0] && calls[0].row), 'row: ' + (calls[0] && typeof calls[0].row));

  // ٢) الفشل تقريري: لو التنبيه وقع، الطلب لسه بيتسجل
  calls = [];
  OA.notifyNewOffer = () => { throw new Error('boom'); };
  const r2 = await post(Object.assign({}, base, { tons: 25 }));
  const c2 = codeOf(r2);
  H.ok('٢) التنبيه اللي بيرمي استثناء مايكسرش إنشاء الطلب', (r2.status === 200 || r2.status === 201) && !!c2, r2.status + ' · ' + String(r2.body).slice(0, 200));

  // ٣) والرفض (promise rejected) كذلك
  OA.notifyNewOffer = () => Promise.reject(new Error('async boom'));
  const r3 = await post(Object.assign({}, base, { tons: 28 }));
  const c3 = codeOf(r3);
  H.ok('٣) التنبيه اللي بيرفض async مايكسرش إنشاء الطلب', (r3.status === 200 || r3.status === 201) && !!c3, r3.status + ' · ' + String(r3.body).slice(0, 200));

  OA.notifyNewOffer = orig;
  H.done();
})().catch((e) => { OA.notifyNewOffer = orig; console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
