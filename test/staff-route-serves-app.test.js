'use strict';
// ============================================================================
// test/staff-route-serves-app.test.js (٢٩ ديسمبر ٢٠٢٦ — STAFF-ROUTE-RETURNS-RAW-JSON)
//   على برود: /app/staff/ كان بيرجّع JSON ٤٠٣ خام لغير المسجّل، و«Not found» للمسجّل،
//   بينما /app/staff/index.html بيفتح. السبب: الستاف بيتقدّم من app-private/app اللي فيه client بس.
//   الفحص ده بيطلب المسارات على سيرفر حقيقي (server.listen على بورت عشوائي).
//   node test/staff-route-serves-app.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os'); const http = require('node:http');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-staffroute');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const { server } = require('../server');

const get = (port, p, cookie) => new Promise((resolve) => {
  const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: cookie ? { cookie } : {} }, (res) => {
    let body = ''; res.on('data', (d) => { body += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  });
  req.on('error', (e) => resolve({ status: 0, error: e.message }));
  req.end();
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const a = await get(port, '/app/staff/');
    ok(a.status === 302, '١) /app/staff/ لغير المسجّل ⇒ تحويل (٣٠٢) مش JSON', a.status + ' ' + String(a.body).slice(0, 80));
    ok(/^\/\?next=/.test(String(a.headers.location || '')), '١) والتحويل لصفحة الدخول', a.headers && a.headers.location);
    const a2 = await get(port, '/app/staff');
    ok(a2.status === 302 || a2.status === 301, '٢) /app/staff بدون سلاش ⇒ تحويل كمان', a2.status);
    const b = await get(port, '/app/staff/index.html');
    ok(b.status === 302, '٣) /app/staff/index.html لغير المسجّل ⇒ تحويل لصفحة الدخول', b.status);

    // DRIVER-ENTRY (قرار main ٢٩ ديسمبر): /driver مدخل تحميل — ٣٠١ لـ/download، و/t/<token> ما اتغيّرش
    const d1 = await get(port, '/driver');
    ok(d1.status === 301 && String(d1.headers.location) === '/download', '٤) /driver ⇒ ٣٠١ إلى /download', d1.status + ' ' + (d1.headers && d1.headers.location));
    const d2 = await get(port, '/driver/?agent=AB12');
    ok(d2.status === 301 && String(d2.headers.location) === '/download', '٥) /driver/?agent=… ⇒ ٣٠١ إلى /download', d2.status + ' ' + (d2.headers && d2.headers.location));
    const dl = await get(port, '/download');
    ok(dl.status === 200 && /<html/i.test(dl.body), '٦) /download بتفتح (٢٠٠ صفحة)', dl.status);
    const tok = 'a'.repeat(32);
    const t = await get(port, '/t/' + tok);
    ok(t.status === 200 && t.body.length > 100, '٧) /t/<token> لسه بيفتح (مدخل السواق الحقيقي)', t.status + ' ' + t.body.length);
  } finally { server.close(); }
  console.log((fail ? 'FAILED ' : 'OK ') + (pass - fail) + '/' + pass);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
