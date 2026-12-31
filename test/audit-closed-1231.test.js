'use strict';
// ============================================================================
// تدقيق الإقفال — ٣١ ديسمبر ٢٠٢٦ · وكيل تدقيق عمود «مقفول»
//   node test/audit-closed-1231.test.js
//
// الغرض: البنود التلاتة اللي في عمود CV = «مقفول» يبقى مع كل واحد تيست
// بيشغّل الكود الحقيقي مش بيقرأ ملفات بس:
//   • UJ-SEO-9  — seo.js نفسه: تحويل diziel.app على نفس المسار، ٣٠١، مسارات التطبيقات مستثناة
//   • UJ-SEO-11 — السيرفر نفسه: صفحة /download وصفحات الموقع ما فيهاش ولا لينك APK على
//                 dashboard.diziel.app، وكل اللينكات على diziel.com
//   • UJ-ORG-8  — سجل تغييرات الصلاحيات فيه «من إيه» (التيست الأصلي test/uj-org-8.test.js)
//
// التيستان القديمان (uj-seo-9-old-host-path / uj-seo-11-apk-links) بيفحصوا نص الملفات
// ويعيدوا كتابة المنطق جوه التيست — يعني بيقيسوا نسخة من الكود مش الكود. هنا بننادي
// الدالة الحقيقية (SEO.redirect) والسيرفر الحقيقي (server.emit('request')).
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-audit-1231');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Audit!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const SEO = require('../seo');
const { server } = require('../server');

// ---------- UJ-SEO-9: دالة التحويل الحقيقية من seo.js ----------
function hit(method, host, target) {
  const u = new URL('http://' + host + target);
  const req = { method, headers: { host }, socket: {}, url: target };
  const out = { status: 0, headers: {} };
  const res = {
    writeHead(s, h) { out.status = s; if (h) Object.assign(out.headers, h); },
    setHeader(k, v) { out.headers[k] = v; },
    end() { out.ended = true; },
    write() { return true; },
  };
  const handled = SEO.redirect(req, res, u);
  return { handled, status: out.status, location: out.headers.Location, ended: !!out.ended };
}

{
  const r1 = hit('GET', 'diziel.app', '/terms');
  ok(r1.handled === true, 'UJ-SEO-9: diziel.app/terms اتمسك بالتحويل الحقيقي', r1);
  ok(r1.status === 301, 'UJ-SEO-9: التحويل 301', r1.status);
  ok(r1.location === 'https://diziel.com/terms', 'UJ-SEO-9: المسار اتحفظ — /terms → /terms مش الروت', r1.location);

  const r2 = hit('GET', 'diziel.app', '/download/diziel-client.apk');
  ok(r2.status === 301 && r2.location === 'https://diziel.com/download/diziel-client.apk', 'UJ-SEO-9: لينك تحميل قديم على .app بيروح على نفس المسار على .com (تحويل واحد)', r2.location);

  const r3 = hit('GET', 'diziel.app', '/apps?x=1&y=2');
  ok(r3.location === 'https://diziel.com/apps?x=1&y=2', 'UJ-SEO-9: البارامترات بتتحفظ', r3.location);

  const r4 = hit('GET', 'diziel.app', '/terms/');
  ok(r4.location === 'https://diziel.com/terms/', 'UJ-SEO-9: الشريط الأخير بيتحفظ', r4.location);

  const r5 = hit('GET', 'diziel.app', '/');
  ok(r5.location === 'https://diziel.com/', 'UJ-SEO-9: الروت يفضل الروت', r5.location);

  const r6 = hit('GET', 'diziel.app', '/api/health');
  ok(r6.handled === false && r6.status === 0, 'UJ-SEO-9: مسارات الـAPI ما بتتحوّلش', r6);
  const r7 = hit('GET', 'diziel.app', '/staff/');
  ok(r7.handled === false, 'UJ-SEO-9: مسارات الموظفين ما بتتحوّلش', r7);
  const r8 = hit('POST', 'diziel.app', '/terms');
  ok(r8.handled === false, 'UJ-SEO-9: مش GET/HEAD ما بيتحوّلش', r8);
  const r9 = hit('GET', 'diziel.com', '/terms');
  ok(r9.handled === false, 'UJ-SEO-9: الدومين الأساسي ما بيتحوّلش على نفسه', r9);
  // تحويل واحد بس: الهدف نفسه مش دومين قديم
  ok(r1.location && new URL(r1.location).host === 'diziel.com', 'UJ-SEO-9: الهدف على .com — يعني التحويل بيخلص في خطوة واحدة');
}

// ---------- UJ-SEO-11: السيرفر الحقيقي والصفحات الحقيقية ----------
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'user-agent': 't-audit-1231' }, opt.headers || {});
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k.toLowerCase()] = v; };
    res.getHeader = function (k) { return this.headers[k.toLowerCase()]; };
    res.writeHead = function (s, h) { this.status = s; if (h) for (const k of Object.keys(h)) this.headers[k.toLowerCase()] = h[k]; };
    res.write = function (b) { this.body += String(b == null ? '' : b); return true; };
    res.end = function (b) { if (b != null) this.body += String(b); finish({ status: this.status, headers: this.headers, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => req.emit('end'), 10);
    setTimeout(() => finish({ status: 0, headers: {}, body: '', timeout: true }), 8000);
  });
}

const apkLinks = (html) => (String(html || '').match(/https?:\/\/[^\s"'<>]+\.apk/gi) || []);
const badHosts = (links) => links.filter((u) => /dashboard\.diziel\.app/i.test(u));

(async () => {
  const dl = await call('GET', '/download');
  ok(dl.status === 200, 'UJ-SEO-11: صفحة التحميل /download بترد ٢٠٠ من السيرفر نفسه', dl.status);
  ok(/text\/html/.test(String(dl.headers['content-type'] || '')), 'UJ-SEO-11: /download بيرجع HTML', dl.headers['content-type']);
  const dlLinks = apkLinks(dl.body);
  ok(dlLinks.length >= 1, 'UJ-SEO-11: صفحة التحميل فيها لينكات APK فعلًا', dlLinks.length);
  ok(badHosts(dlLinks).length === 0, 'UJ-SEO-11: مفيش ولا لينك APK على dashboard.diziel.app في /download', badHosts(dlLinks));
  ok(dlLinks.every((u) => /^https:\/\/diziel\.com\//i.test(u)), 'UJ-SEO-11: كل لينكات APK في /download على diziel.com', dlLinks.slice(0, 4));

  for (const p of ['/site-preview-v1/', '/apps']) {
    const r = await call('GET', p);
    ok(r.status === 200, 'UJ-SEO-11: ' + p + ' بترد ٢٠٠', r.status);
    const links = apkLinks(r.body);
    ok(badHosts(links).length === 0, 'UJ-SEO-11: ' + p + ' مفيهاش لينك APK على dashboard', badHosts(links));
  }

  const pv = await call('GET', '/site-preview-v1/');
  const pvLinks = apkLinks(pv.body);
  ok(pvLinks.length >= 2, 'UJ-SEO-11: صفحة الموقع فيها لينكات التطبيقات', pvLinks.length);
  ok(pvLinks.every((u) => /^https:\/\/diziel\.com\//i.test(u)), 'UJ-SEO-11: كل لينكات التطبيقات في صفحة الموقع على diziel.com', pvLinks.slice(0, 4));

  console.log('\naudit-closed-1231: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
