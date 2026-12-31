'use strict';
// ============================================================================
// test/PAY-SCHED-LABEL-FROM-SETTINGS.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   اسم اختيار «ميعاد الدفع» في شاشة العروض كان بيقول «عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ»
//   مكتوبة بإيد. بقى من /api/settings/pay-sched-pcts (نفس paysched اللي بينفّذ).
//   الفحص: المسار بيرجّع الإعداد وبيتحرك معاه · والواجهة بتبني الاسم من PT_SCHED مش من نص ثابت.
//   node test/PAY-SCHED-LABEL-FROM-SETTINGS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('payschedlabel');
const ok = H.ok;
const D = require(path.join(ROOT, 'db'));
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

(async () => {
  // ١) الواجهة مابتقولش النسب كرقم ثابت
  ok(APP.indexOf("'عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ'") < 0, '١) مفيش نص نسب سداد ثابت في app.js');
  ok(/const paySchedLabel = \(\) =>/.test(APP) && /PT_SCHED\.deposit/.test(APP), '٢) الاسم بيتبني من PT_SCHED');
  ok(/await loadPaySched\(\)/.test(APP), '٣) الشاشة بتحمّل النسب قبل بناء الاختيار');

  // ٢) المسار بيرجّع الإعداد الشغال
  const u = H.user('sales1', 'sales', {});
  const ck = H.sess(u.id || u);
  const r1 = await H.call('GET', '/api/settings/pay-sched-pcts', { cookie: ck });
  ok(r1.status === 200, '٤) المسار بيرد ٢٠٠ لغير المالك (السيلز)', r1.status);
  ok(r1.json && r1.json.deposit === 10 && r1.json.after_load === 50 && r1.json.before_unload === 40, '٥) الافتراضي ١٠ · ٥٠ · ٤٠', JSON.stringify(r1.json));

  // ٣) تغيير الإعداد ⇒ المسار يتحرك
  const own = H.user('own7', 'admin');
  try { H.ins('owner_accounts', { username: 'own7' }); } catch (e) { }
  const ckO = H.sess(own);
  const put = await H.call('PUT', '/api/settings', { cookie: ckO, body: { pay_sched_deposit: 15, pay_sched_after_load: 45, pay_sched_before_unload: 40 } });
  ok(put.status === 200, '٦) الإعداد اتغيّر', put.status + ' ' + String(put.body).slice(0, 100));
  const r2 = await H.call('GET', '/api/settings/pay-sched-pcts', { cookie: ck });
  ok(r2.json && r2.json.deposit === 15 && r2.json.after_load === 45, '٧) المسار رجّع ١٥ · ٤٥ · ٤٠ بعد التغيير', JSON.stringify(r2.json));

  // ٤) بدون تسجيل دخول مرفوض
  const r3 = await H.call('GET', '/api/settings/pay-sched-pcts', {});
  ok(r3.status === 401 || r3.status === 403, '٨) بدون جلسة ⇒ مرفوض', r3.status);

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
