'use strict';
// ============================================================================
// UJ-CREDIT-046-ACCEPT — اتحدّث ٢٥ ديسمبر ٢٠٢٦ بعد قرار محمد الجديد
//
// التاريخ: قرار محمد 2026-12-22 (أمر 046) كان «مفيش ائتمان عملاء خالص» — فالاختبار ده
// كان بيتأكد إن check() بترجّع «مسموح» من أول سطر وإن القبول بيعدي من غير أي سبب.
//
// قرار محمد 2026-12-25 (عبر main) لغى ده: «الحد الافتراضي صفر لأي عميل... والبوابة لازم
// تشتغل عند صفر». فالبند CREDIT-GATE-IS-DOC-NOT-GATE بيتقفل على القاعدة الجديدة.
// الاختبار اتحدّث كاختبار (مش الكود اللي اتظبط عشانه):
//   • القبول فوق الحد من غير سبب مكتوب = ٤٠٠.
//   • القبول فوق الحد بسبب مكتوب = ٢٠٠ + سطر offers_accept_credit_override في التدقيق.
//   • check() بقت بتحسب: over=true وlimit=1000 على الفيكستشر.
//
// الفيكستشر: عميل حده ١٬٠٠٠ وعليه أقساط ٥٬٠٠٠ وعرض بـ١٠٬٠٠٠.
// ============================================================================
const H = require('./_evharness').boot('cr046acc');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);

  H.ins('parties', { code: 'CL-NB', name: 'عميل أقساط', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'آجل ٣٠ يوم', credit_days: 30, credit_limit: 1000, phone: '01000000077', email: 'nb@x.co' });

  const DP = require('../debtplans');
  try { DP.ensure(); } catch (e) {}
  H.ins('debt_plans', { code: 'DP-NB', party: 'CL-NB', status: 'نشط', total: 5000, count: 1, created_at: new Date().toISOString() });
  H.ins('debt_installments', { plan: 'DP-NB', seq: 1, due_date: later, amount: 5000, paid_amount: 0, status: 'مستحق' });

  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', gov: 'القاهرة', lat: 30.0444, lng: 31.2357, active: 1 });
  H.ins('places', { code: 'PL-ASY', name: 'أسيوط', gov: 'أسيوط', lat: 27.1809, lng: 31.1837, active: 1 });

  H.ins('offers', { code: 'OF-NB', client: 'CL-NB', status: 'جديد', approval: 'معتمد', client_ok: 'موافق', client_ok_at: new Date().toISOString(), price_confirm: 'نعم', price_confirmed_at: new Date().toISOString(), date: today, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', price: 10000, trucks_needed: 1, currency: 'EGP', pay_terms: 'آجل ٣٠ يوم', deliver_by: later, weigh_tol: 0.003, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });

  const uOps = H.user('qa-nb-ops', 'admin', { email_verified: 1 });
  const ck = H.sess(uOps);

  const r0 = await H.call('POST', '/api/offers/OF-NB/accept', { cookie: ck, body: { action: 'claim' } });
  H.ok(r0.status === 200, '٠) استلام الطلب (claim)', r0.status + ' ' + String((r0.json && r0.json.error) || r0.body || '').slice(0, 120));

  const r1 = await H.call('POST', '/api/offers/OF-NB/accept', { cookie: ck, body: { action: 'accept' } });
  const msg1 = String((r1.json && r1.json.error) || r1.body || '');
  H.ok(r1.status === 400, '١) قبول فوق الحد من غير سبب = ٤٠٠', r1.status + ' ' + msg1.slice(0, 200));
  H.ok(/حد ائتمان|لن يُقبل/.test(msg1), '١) الرسالة بتشرح إنه تعدّى الحد', msg1.slice(0, 160));

  // 2026-12-25 (قرار محمد ٦:٤٥ م): «تم الاتفاق» محتاج اعتماد سعر — الفحص ده بيقيس حد الائتمان،
  // فبنسجّل اعتماد السعر الأول عشان الفحص يفضل بيقيس اللي بيمسكه.
  require('../priceapprove').approve('OF-NB', { username: 'qa-nb-acc', role: 'acc_mgr' }, 'اعتماد اختبار');
  const r2 = await H.call('POST', '/api/offers/OF-NB/accept', { cookie: ck, body: { action: 'accept', reason: 'موافقة مالية مكتوبة — اعتماد محمد' } });
  const msg2 = String((r2.json && r2.json.error) || r2.body || '');
  H.ok(r2.status === 200, '٢) قبول فوق الحد بسبب مكتوب = ٢٠٠', r2.status + ' ' + msg2.slice(0, 200));
  const acts = [];
  for (const [t, col] of [['action_log', 'action'], ['audit', 'action']]) {
    try { acts.push(...H.db.prepare('SELECT ' + col + ' AS action FROM ' + t + " WHERE " + col + " LIKE '%credit%'").all().map((r) => r.action)); } catch (e) {}
  }
  H.ok(acts.length > 0, '٢) التجاوز اتسجل في التدقيق', acts);

  const CG = require('../credit-gate');
  const c = CG.check('OF-NB');
  H.ok(c && c.ok === true && c.over === true, '٣) check() بترجّع over=true على الفيكستشر', c && JSON.stringify(c).slice(0, 160));
  H.ok(c && Number(c.limit) === 1000, '٣) check() بترجّع الحد الصح (١٠٠٠)', c && c.limit);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
