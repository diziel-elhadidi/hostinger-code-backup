'use strict';
// test/tg-09-staging-silent.test.js — 2026-12-22 · TG-09
//
// العيب: تنبيهات التشغيل كانت بتطلع من أي بيئة. المراقبة نفسها متقفلة على التيست صح
// (startBackground مش بيشتغل مع DZ_STAGING_NO_JOBS=1)، لكن تنبيه دخول الأدمن
// (server.js:1891 → adminwatch) كان مربوط بـADMINWATCH_DRY بس، فأي دخول على التيست
// كان بيبعت للمجموعة الحقيقية.
// الإصلاح: الحارس في المرسل الواحد (monitor/tg.js) — على DZ_STAGING_NO_JOBS=1 كل تنبيه
// بيرجع «staging» ومش بيتبعت، مع مخرج MONITOR_ALERTS_ON_STAGING=1 للتدريبات.
//
// بيفشل على الكود القديم (tg.js بيسيب كل حاجة تعدي) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

const tg = require(path.join(ROOT, 'monitor', 'tg'));

(async function main() {
  ok(typeof tg.allowed === 'function' && typeof tg.staging === 'function', 'tg.js فيه حارس البيئة');

  const base = { MONITOR_TELEGRAM_TOKEN: 'T', MONITOR_CHAT_ID: 'C' };
  const staging = Object.assign({ DZ_STAGING_NO_JOBS: '1' }, base);

  let calls = 0;
  const fakeFetch = async () => { calls++; return { status: 200, json: async () => ({ ok: true }) }; };

  // ---- ١) على التيست: مفيش إرسال ----
  const r1 = await tg.send('تنبيه', { env: staging, fetch: fakeFetch });
  ok(r1.ok === false && r1.via === 'staging' && calls === 0, 'التيست ما بيبعتش تنبيهات', JSON.stringify(r1));
  ok(tg.allowed(staging) === false, 'الحارس بيقول التيست ممنوع');
  ok(tg.staging(staging) === true, 'الحارس بيعرف التيست من DZ_STAGING_NO_JOBS');

  // ---- ٢) برود: بيبعت ----
  const r2 = await tg.send('تنبيه', { env: base, fetch: fakeFetch });
  ok(r2.ok === true && r2.via === 'telegram' && calls === 1, 'برود بيبعت عادي', JSON.stringify(r2));

  // ---- ٣) تدريب على التيست بمخرج صريح ----
  const r3 = await tg.send('تنبيه', { env: Object.assign({ MONITOR_ALERTS_ON_STAGING: '1' }, staging), fetch: fakeFetch });
  ok(r3.ok === true && calls === 2, 'MONITOR_ALERTS_ON_STAGING=1 بيفتح الإرسال للتدريب', JSON.stringify(r3));

  // ---- ٤) نفس الحارس بيغطي كل المرسلين (كلهم على monitor/tg) ----
  for (const f of ['monitor/alert.js', 'adminwatch.js', 'payreview.js']) {
    const s = read(f);
    ok(/monitor\/tg|'\.\/tg'/.test(s), f + ' بيبعت من monitor/tg (فالحارس بيسري عليه)');
  }
  const aw = read('adminwatch.js');
  ok(/r\.via === 'staging'/.test(aw), 'adminwatch بيسجل staging بدل failed');
  ok(/DZ_STAGING_NO_JOBS/.test(read('server.js')), 'السيرفر نفسه بيعرف DZ_STAGING_NO_JOBS (نفس المفتاح)');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
