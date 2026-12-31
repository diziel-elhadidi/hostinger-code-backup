'use strict';
// ============================================================================
// test/TERMS-PAY-SCHED-FROM-SETTINGS.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   «أي رقم على صفحة قانونية والنظام بينفذه لازم يتقرا من الإعدادات. الرقم المكتوب بإيد = عقد مكسور.»
//   صفحة الشروط كانت بتقول «١٠٪ عربون · ٦٠٪ تحميل · ٣٠٪ تسليم» والنظام بينفّذ ١٠ · ٥٠ · ٤٠ (paysched.js).
//   الفحص: الصفحة = أرقام paysched بالحرف، وبتتغيّر مع الإعداد في نفس التشغيل، ومفيش رقم مكتوب في القالب.
//   node test/TERMS-PAY-SCHED-FROM-SETTINGS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('termspay');
const ok = H.ok;
const LA = require(path.join(ROOT, 'legaladdr'));
const PS = require(path.join(ROOT, 'paysched'));
const D = require(path.join(ROOT, 'db'));

const TPL = () => fs.readFileSync(path.join(ROOT, 'templates', 'legal', 'terms-index.html'), 'utf8');
const AR = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
const line = (b) => { const m = String(b).match(/السداد على ثلاث دفعات:[^.]{0,120}/); return m ? m[0] : ''; };

(async () => {
  // ١) القالب فيه علامات مش أرقام
  const tpl = TPL();
  ok(!/السداد على ثلاث دفعات:\s*[٠-٩\d]/.test(tpl), '١) القالب مفيهوش نسب سداد مكتوبة بإيد');
  ok(/__PAY_DEPOSIT_PCT__/.test(tpl) && /__PAY_AFTER_LOAD_PCT__/.test(tpl) && /__PAY_BEFORE_UNLOAD_PCT__/.test(tpl), '٢) التلاتة علامات في القالب');

  // ٢) الافتراضي: النظام ١٠/٥٠/٤٠ والصفحة بتقول نفس الرقم
  const p0 = PS.pctsFresh();
  ok(p0[0] === 10 && p0[1] === 50 && p0[2] === 40, '٣) النظام بينفّذ ١٠ · ٥٠ · ٤٠', p0);
  const html0 = LA.fill(tpl, '', '');
  const l0 = line(html0);
  ok(l0.includes(AR(10)) && l0.includes(AR(50)) && l0.includes(AR(40)), '٤) الصفحة بتقول ١٠ · ٥٠ · ٤٠ زي النظام', l0);
  ok(!l0.includes(AR(60)) && !l0.includes(AR(30)), '٥) مفيش ٦٠ ولا ٣٠ القديمة على الصفحة', l0);

  // ٣) تغيير الإعداد ⇒ الصفحة تتحرك معاه (نفس التشغيل)
  const own = H.user('own2', 'admin');
  try { H.ins('owner_accounts', { username: 'own2' }); } catch (e) { }
  const ck = H.sess(own);
  const put = await H.call('PUT', '/api/settings', { cookie: ck, body: { pay_sched_deposit: 20, pay_sched_after_load: 40, pay_sched_before_unload: 40 } });
  ok(put.status === 200, '٦) الإعداد اتغيّر', put.status + ' ' + String(put.body).slice(0, 120));
  const p1 = PS.pctsFresh();
  ok(p1[0] === 20 && p1[1] === 40 && p1[2] === 40, '٧) النظام بقى ٢٠ · ٤٠ · ٤٠', p1);
  const l1 = line(LA.fill(tpl, '', ''));
  ok(l1.includes(AR(20)) && l1.includes(AR(40)), '٨) الصفحة اتحركت مع الإعداد (٢٠ · ٤٠ · ٤٠)', l1);
  const r = await H.call('GET', '/terms/', { cookie: ck });
  const served = String(r.body || '');
  ok(r.status === 200 && line(served).includes(AR(20)), '٩) /terms/ نفسه بيرد بالنسب الجديدة', r.status + ' :: ' + line(served));

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
