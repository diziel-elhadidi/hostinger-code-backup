'use strict';
// ============================================================================
// test/staff-route-serves-dashboard.test.js (٣٠ ديسمبر ٢٠٢٦ — STAFF-ROUTE-SERVES-DASHBOARD)
//   قبل كده: /staff/ كان بيتحوّل 302 على /app/staff/ (تطبيق الفلاتر staff_app 0.2.0)،
//   فلوحة الموظفين — index.html + app.js — مكانتش بتوصل للموظف من المسار اللي بيستخدمه.
//   الإصلاح: التحويل اتشال، و/staff/ بقى يخدم الداشبورد من فرع APPS[seg] في serveStatic.
//   /app/staff/ بيفضل زي ما هو (تطبيق الموبايل بيستخدم الـAPI).
//   السيرفر هنا مالوش بورت (البيئة من غير loopback) — بنبعت الطلب لمستمع 'request' مباشرة.
//   node test/staff-route-serves-dashboard.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os'); const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-staffdash');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const { server } = require('../server');
function call(p) {
  return new Promise((resolve) => {
    const req = new Readable({ read() { this.push(null); } });
    req.method = 'GET'; req.url = p; req.headers = { host: 'localhost', 'user-agent': 'dz-test' };
    req.socket = { remoteAddress: '127.0.0.1', encrypted: false };
    const chunks = [];
    const res = {
      statusCode: 0, headers: {}, headersSent: false,
      setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; return this; },
      getHeader(k) { return this.headers[String(k).toLowerCase()]; },
      writeHead(c, h) { this.statusCode = c; this.headersSent = true; if (h && typeof h === 'object') for (const k of Object.keys(h)) this.headers[k.toLowerCase()] = h[k]; return this; },
      write(d) { if (d) chunks.push(Buffer.from(d)); return true; },
      end(d) { if (d) chunks.push(Buffer.from(d)); resolve({ status: this.statusCode, headers: this.headers, body: Buffer.concat(chunks).toString('utf8') }); },
      on() { return this; }, once() { return this; }, emit() { return false; },
    };
    try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, headers: {}, body: '', error: e.message }); }
    setTimeout(() => resolve({ status: 0, headers: {}, body: '', error: 'timeout' }), 15000);
  });
}

(async () => {
  const staff = await call('/staff/');
  ok(staff.status === 200, '/staff/ بيرد 200 (الداشبورد)', 'status=' + staff.status + ' ' + (staff.error || ''));
  ok(/app\.js/.test(staff.body || ''), '/staff/ بيحمّل app.js', String(staff.body || '').slice(0, 100));
  ok(/نظام الإدارة/.test(staff.body || ''), '/staff/ عنوانه «نظام الإدارة»', (String(staff.body || '').match(/<title>[^<]*<\/title>/) || [''])[0]);
  ok(!/main\.dart\.js/.test(staff.body || ''), '/staff/ مش تطبيق الفلاتر (مفيش main.dart.js)', '');

  const noSlash = await call('/staff');
  ok(noSlash.status === 302 && String(noSlash.headers.location) === '/staff/', '/staff (من غير سلاش) → 302 على /staff/', 'status=' + noSlash.status + ' loc=' + noSlash.headers.location);

  const appStaff = await call('/app/staff/');
  ok(appStaff.status !== 404 && appStaff.status !== 500 && appStaff.status !== 0, '/app/staff/ لسه بيرد (متكسرش)', 'status=' + appStaff.status + ' ' + (appStaff.error || ''));
  ok(appStaff.status === 302 && /next=/.test(String(appStaff.headers.location || '')), '/app/staff/ للزائر → 302 على صفحة الدخول', 'loc=' + appStaff.headers.location);

  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
