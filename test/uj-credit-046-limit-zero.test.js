'use strict';
// ============================================================================
// UJ-CREDIT-046-LIMIT-ZERO — اتحدّث ٢٥ ديسمبر ٢٠٢٦ بعد قرار محمد الجديد
//
// التاريخ: قرار محمد 2026-12-22 (أمر 046) كان «مفيش ائتمان عملاء خالص» — فالاختبار ده
// كان بيتأكد إن check() بترجّع «مسموح» من أول سطر وإن القبول بيعدي من غير أي سبب.
//
// قرار محمد 2026-12-25 (عبر main) لغى ده: «الحد الافتراضي صفر لأي عميل... والبوابة لازم
// تشتغل عند صفر». فالبند CREDIT-GATE-IS-DOC-NOT-GATE بيتقفل على القاعدة الجديدة.
// الاختبار اتحدّث كاختبار (مش الكود اللي اتظبط عشانه):
//   • حد = ٠ ⇒ مفيش بوابة خالص (قرار محمد: «عميل ائتمانه ٠ مفيش عليه بوابة»).
//
// الفيكستشر: عميل حده ٠ وعليه أقساط ٥٬٠٠٠ وعرض بـ١٠٬٠٠٠ — القبول لازم يعدّي.
// ============================================================================
const H = require('./_evharness').boot('cr046zero');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);

  H.ins('parties', { code: 'CL-Z0', name: 'عميل أقساط', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'آجل ٣٠ يوم', credit_days: 30, credit_limit: 0, phone: '01000000077', email: 'nb@x.co' });

  const DP = require('../debtplans');
  try { DP.ensure(); } catch (e) {}
  H.ins('debt_plans', { code: 'DP-Z0', party: 'CL-Z0', status: 'نشط', total: 5000, count: 1, created_at: new Date().toISOString() });
  H.ins('debt_installments', { plan: 'DP-Z0', seq: 1, due_date: later, amount: 5000, paid_amount: 0, status: 'مستحق' });

  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', gov: 'القاهرة', lat: 30.0444, lng: 31.2357, active: 1 });
  H.ins('places', { code: 'PL-ASY', name: 'أسيوط', gov: 'أسيوط', lat: 27.1809, lng: 31.1837, active: 1 });

  H.ins('offers', { code: 'OF-Z0', client: 'CL-Z0', status: 'جديد', approval: 'معتمد', client_ok: 'موافق', client_ok_at: new Date().toISOString(), price_confirm: 'نعم', price_confirmed_at: new Date().toISOString(), date: today, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', price: 10000, trucks_needed: 1, currency: 'EGP', pay_terms: 'آجل ٣٠ يوم', deliver_by: later, weigh_tol: 0.003, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });

  const uOps = H.user('qa-nb-ops', 'admin', { email_verified: 1 });
  // قرار محمد ١٦ ديسمبر ٢٠٢٦: السعر لازم اعتماد مدير الحساب قبل البث للملاك (priceapprove).
  //   الفيكستشر كان بيحط حقل قديم (price_confirm) والبوابة بتقرا offer_price_approvals — فكانت بترفض ٤٠٠.
  const _accMgr = H.user('qa-acc-mgr', 'admin', { email_verified: 1 });
  for (const _c of ['OF-Z0']) require('../priceapprove').approve(_c, _accMgr);

  const ck = H.sess(uOps);

  const r0 = await H.call('POST', '/api/offers/OF-Z0/accept', { cookie: ck, body: { action: 'claim' } });
  H.ok(r0.status === 200, '٠) استلام الطلب (claim)', r0.status + ' ' + String((r0.json && r0.json.error) || r0.body || '').slice(0, 120));

  const r1 = await H.call('POST', '/api/offers/OF-Z0/accept', { cookie: ck, body: { action: 'accept' } });
  const msg1 = String((r1.json && r1.json.error) || r1.body || '');
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦: «الحد الافتراضي صفر لأي عميل… والبوابة لازم تشتغل عند صفر».
  //   الفحص القديم (قرار ٢٢ ديسمبر «مفيش ائتمان خالص») كان بيتوقع ٢٠٠ — اتقلب على القاعدة الجديدة.
  H.ok(r1.status === 402, '1) عميل حده صفر + آجل: القبول مرفوض (٤٠٢) — البوابة شغالة عند صفر', r1.status + ' ' + msg1.slice(0, 200));
  H.ok(/حد|ائتمان/.test(msg1), '1) والرسالة بتقول السبب (الحد الائتماني)', msg1.slice(0, 160));

  const acts = [];
  for (const [t, col] of [['action_log', 'action'], ['audit', 'action']]) {
    try { acts.push(...H.db.prepare('SELECT ' + col + ' AS action FROM ' + t + " WHERE " + col + " LIKE '%credit_override%'").all().map((r) => r.action)); } catch (e) {}
  }
  H.ok(acts.length === 0, '٢) ومفيش سطر تجاوز في التدقيق (مفيش بوابة اتفتحت)', acts);

  const CG = require('../credit-gate');
  const c = CG.check('OF-Z0');
  // قرار ٢٥ ديسمبر: صفر = مقفول على الآجل (مش «بيعدّي بلا بوابة»).
  H.ok(c && c.ok === false && c.over === true, '3) check() بترجّع ok=false وover=true على حد صفر', c && JSON.stringify(c).slice(0, 160));
  H.ok(c && Number(c.limit) === 0, '٣) والحد المقروء = ٠', c && c.limit);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
