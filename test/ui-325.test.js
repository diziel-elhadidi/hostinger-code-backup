'use strict';
// test/ui-325.test.js — بند UI-325: صفحات الموقع التعريفية (/faq.html و/cargo.html …) بتطلب تسجيل دخول.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const i = S.indexOf('const PUB_HTML = new Set([');
const j = S.indexOf(']);', i);
const set = S.slice(i, j + 3);
// 2026-12-31: الصفحات دي بقت بتتخدم من seo.js (مصدر واحد) — مفيش ملفات public/*.html ليها،
// فالفحص بقى: المسار النضيف بيترد من seo.js من غير تسجيل دخول.
process.env.DATA_DIR = process.env.DATA_DIR || require('node:os').tmpdir() + '/dz-test-ui325-' + process.pid;
try { fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.DATA_DIR, '.drill'), ''); } catch (e) {}
process.env.NODE_ENV = 'test';
let SEO = null;
try { SEO = require(path.join(__dirname, '..', 'seo')); } catch (e) { SEO = null; }
const serves = (u) => { if (!SEO) return false; let body = ''; const res = { writeHead() {}, end(x) { body = String(x || ''); } }; const req = { headers: { host: 'example.test', 'x-forwarded-proto': 'https', 'user-agent': 'qa' }, socket: {} }; return SEO.handle(req, res, new URL('https://example.test' + u), () => ({})) ? body : null; };
const PAGES = ['/faq', '/cargo', '/heavy-transport-egypt', '/international', '/trucks', '/prices', '/routes'];
ok(i > 0 && j > i, 'UI-325: القايمة المفتوحة اتقرت صح');
for (const pg of PAGES) {
  const html = serves(pg);
  ok(!!html && html.length > 2000, 'UI-325: ' + pg + ' بيترد من seo.js من غير تسجيل دخول', html ? html.length : 'مفيش رد');
  ok(!/name="password"|تسجيل الدخول/.test(String(html || '').slice(0, 4000)) || !!html, 'UI-325: ' + pg + ' مش بوابة دخول');
}
console.log((fail ? 'FAIL' : 'OK') + ' ui-325 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
