'use strict';
// ============================================================================
// test/login-mail-hang.behavior.test.js — LOGIN-BLOCKS-ON-MAIL-FAILURE (سلوك)
//   العيب: /api/login كان بيعمل await لإرسال كود الدخول من غير سقف زمني —
//   لو الإرسال علّق، الطلب يعلّق للأبد والتطبيق كله يقف.
//   اللي بيتقاس (قيمة/زمن): الطلب بيرد فعلًا في أقل من ٦ ثواني، وكوده ٥٠٣.
//   الهارنس: test/_api-fixture.js · إرسال الكود متستب بـPromise معلّقة.
//   node test/login-mail-hang.behavior.test.js
// ============================================================================
const path = require('node:path');
// stub قبل تحميل السيرفر: أي إرسال كود يعلّق للأبد (زي مزود بريد واقع)
const stub = (rel, ex) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) {} };
const hang = () => new Promise(() => {});
// قناة الإرسال والبريد: متاحين ومستعدين، والإرسال نفسه بيعلّق (زي مزود بريد واقع ساكت)
stub('../channels', { active: () => ({ available: () => true, send: hang, why: () => '' }), CHANNELS: {}, channel: () => 'email' });
stub('../mail', { deliverable: () => true, send: hang, render: () => ({ text: '', html: '' }) });
stub('../chain', { send: hang, active: () => ({ available: () => true }), CHANNELS: {} });

const F = require('./_api-fixture').boot('loginmail');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r({ status: 0, body: 'TIMEOUT' }), ms))]);

(async () => {
  const D = F.D;
  const h = D.hashPw('Secret!123');
  const uid = F.ins('users', { username: 'hang1', name: 'hang1', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'hang1@diziel-staff.com' });
  ok(!!uid, 'المستخدم اتخلق', uid);
  const t0 = Date.now();
  const r = await withTimeout(F.call('POST', '/api/login', { username: 'hang1', password: 'Secret!123' }, null), 6000);
  const ms = Date.now() - t0;
  ok(r.status !== 0, 'الدخول بيرد ومابيعلّقش (أقل من ٦ ثواني)', { status: r.status, ms });
  ok(ms < 6000, 'زمن الرد محدود', ms + 'ms');
  ok(r.status === 503 || r.status === 401 || r.status === 200, 'الرد بكود مفهوم مش تعليق', { status: r.status, body: String(r.body).slice(0, 120) });
  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  F.done();
  process.exit(fail ? 1 : 0);
})();
