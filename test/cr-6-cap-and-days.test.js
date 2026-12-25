'use strict';
// CR-06 — كود الشيت (ذاكرة ديزل): test/cr-6-cap-and-days.test.js
// ============================================================================
// test/cr-6-cap-and-days.test.js — السطر ٦: السقف والمدة
// المدخل: حد معتمد ٥٠٠٬٠٠٠، طلب ٤٠٠٬٠٠٠ مفتوح، وأقصى مدة ٦٠ يوم (من الإعدادات).
// المخرج المتوقع: الآجل المفتوح كله مايعدّيش الحد، والطلب اللي يعدّي الحد أو المدة يترفض،
// وأي تغيير في الإعدادات بيغيّر السلوك من غير كود.
// ============================================================================
const H = require('./_evharness').boot('CR-06');
const CR = require('../credit-requested');
const S = require('./_crseed');
const ctx = S.seed(H);
const ok = H.ok;

(async () => {
  await S.approveLimit(H, ctx, 'C1', 500000);
  await S.supplierPref(H, ctx, ctx.ck.s1, true);

  const first = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 400000, days: 30 } });
  ok(first.status === 201, 'CR-06: طلب ٤٠٠٬٠٠٠ داخل الحد اتعمل', first.status + ' ' + String(first.body || '').slice(0, 120));

  const overCap = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 200000, days: 30 } });
  ok(overCap.status === 422 && overCap.json.code === 'CR_OVER_CAP', 'CR-06: ٤٠٠٬٠٠٠ مفتوح + ٢٠٠٬٠٠٠ يعدّي الحد ⇒ مرفوض (٤٢٢)', overCap.status + ' ' + String(overCap.body || '').slice(0, 140));

  const overDays = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 100000, days: 61 } });
  ok(overDays.status === 422 && overDays.json.code === 'CR_MAX_DAYS', 'CR-06: ٦١ يوم يعدّي أقصى مدة ٦٠ ⇒ مرفوض (٤٢٢)', overDays.status);

  const fit = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 100000, days: 60 } });
  ok(fit.status === 201, 'CR-06: ١٠٠٬٠٠٠ على ٦٠ يوم جوه الحد والمدة ⇒ اتعمل', fit.status);
  ok(CR.openCredit('C1') === 500000, 'CR-06: الآجل المفتوح بقى ٥٠٠٬٠٠٠ = الحد بالظبط', CR.openCredit('C1'));
  ok(CR.eligibility('C1').credit_available === false, 'CR-06: الحد اتستهلك ⇒ الآجل مقفول تاني', CR.eligibility('C1').reasons);

  // المدة من الإعدادات: ٩٠ يوم يفتح ٦١ — والحد مرفوع الأول عشان السقف ميزحمش على اختبار المدة
  const set = await H.call('PUT', '/api/settings', { cookie: ctx.ck.adm, body: { credit_requested: { max_days: 90 } } });
  ok(set.status === 200 && CR.cfg().max_days === 90, 'CR-06: أقصى مدة اتغيرت لـ٩٠ من الإعدادات', CR.cfg().max_days);
  await S.approveLimit(H, ctx, 'C1', 600000);
  const seventy = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 1, days: 70 } });
  ok(seventy.status === 201, 'CR-06: ٧٠ يوم بقى مقبول بعد تغيير الإعداد', seventy.status + ' ' + String(seventy.body || '').slice(0, 120));
  const eighty = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 1, days: 91 } });
  ok(eighty.status === 422, 'CR-06: ٩١ يوم لسه مرفوض', eighty.status);

  // والحد نفسه على العميل: رفعه يفتح مكان
  ok(CR.eligibility('C1').headroom === 99999, 'CR-06: رفع الحد لـ٦٠٠٬٠٠٠ فتح ٩٩٬٩٩٩ متاح', CR.eligibility('C1').headroom);

  H.done();
})().catch((e) => { console.error('ERR', (e && e.stack) || e); process.exit(1); });
