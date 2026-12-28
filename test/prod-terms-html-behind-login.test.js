"use strict";
// PROD-TERMS-HTML-BEHIND-LOGIN — صفحة الشروط لازم ترد ٢٠٠ من غير جلسة (شرط جوجل بلاي والتشغيل).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-g3bterms-'));
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
(async () => {
  const { server } = require('../server');
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async (p) => { const r = await fetch(base + p, { redirect: 'manual' }); return { status: r.status, loc: r.headers.get('location') }; };
  const terms = await get('/terms.html');
  ok(terms.status === 200, '/terms.html بيرد ٢٠٠ من غير جلسة', terms);
  const priv = await get('/privacy.html');
  ok(priv.status === 200, '/privacy.html بيرد ٢٠٠ من غير جلسة', priv);
  const del = await get('/account-deletion.html');
  ok(del.status === 200, '/account-deletion.html بيرد ٢٠٠ من غير جلسة', del);
  console.log((fail ? 'FAIL' : 'PASS') + ' prod-terms ' + pass + '/' + (pass + fail));
  server.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x استثناء: ' + (e && e.message)); process.exit(1); });
