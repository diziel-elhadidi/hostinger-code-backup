'use strict';
// ============================================================================
// UJ-SEO-10 (2026-12-22) — الروابط القانونية العربية + الـcanonical
// العيب الحيّ: /privacy/ar و/terms/ar بيرجعوا 404 على dashboard.diziel.app،
// وcanonical صفحات قانونية كان على diziel.app (دومين بيعمل 301 لـdiziel.com).
// الاختبار بيمسك التلاتة: المسارات، الـcanonical، وإن مفيش canonical مكرر على الرئيسية.
//   node test/uj-seo-10-ar-legal.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const S = rd('server.js');
for (const [route, file, canon] of [
  ['/privacy/ar', 'privacy.html', 'https://diziel.com/privacy/'],
  ['/terms/ar', 'terms.html', 'https://diziel.com/terms/'],
  ['/privacy/en', 'en/privacy.html', 'https://diziel.com/privacy/en/'],
]) {
  ok(S.indexOf("'" + route + "': ['" + file + "', '" + canon + "'") > 0, route + ': مسار مربوط بـ' + file + ' والـcanonical ' + canon);
}
ok(/X-Robots-Tag'\] = 'noindex'/.test(S), 'صفحة الشروط العربية لسه noindex زي /terms (لحد مراجعة المحامي)');

// مفيش canonical على .app في أي صفحة قانونية في الريبو
for (const f of ['templates/legal/terms.html', 'templates/legal/privacy.html', 'public/en/privacy.html', 'templates/legal/account-deletion.html', 'public/account-deletion-en.html']) {
  const m = rd(f).match(/<link rel="canonical" href="([^"]+)"/);
  ok(!m || m[1].indexOf('diziel.com') > 0, f + ': الـcanonical على diziel.com', m && m[1]);
}

// الرئيسية: canonical واحد بس بعد homeHtml (index.html بقى فيه واحد ثابت)
ok((rd('public/index.html').match(/rel="canonical"/g) || []).length === 1, 'public/index.html: canonical واحد');
ok(rd('seo.js').indexOf('raw.replace(/<link rel="canonical"[^>]*>\\s*/g, ' + String.fromCharCode(39,39) + ')') > 0, 'seo.js: homeHtml بيشيل الـcanonical الثابت قبل ما يحط بتاع baseOf (مش اتنين)');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
