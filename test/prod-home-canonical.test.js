'use strict';
// ============================================================================
// PROD-HOME-CANONICAL (2026-12-22) — ويقفل معه PROD-INDEX-CANONICAL-DUP
// العيب اللي كان على الإنتاج:
//   /            → ٠ canonical   (seo.js بيشيل الموجود وبيحط بتاعه عند <!--manifest-->
//                                 اللي server.js بياكلها قبل ما الدالة تشتغل)
//   /index.html  → ٢ canonical   (المصدر public/index.html فيه العلامة مرتين)
// الاختبار بيحرس:
//   ١) المصدر فيه canonical واحد بس.
//   ٢) homeHtml() بترجّع واحد بالظبط — حتى لو العلامة <!--manifest--> اتاكلت قبلها.
//   ٣) لو مفيش </head> خالص، الـhead بيتحط في الأول (مش بيضيع).
//   ٤) الاستبدال مابقاش معتمد على العلامة، وserver.js لسه بيحط مانيفست الموقع.
//   node test/prod-home-canonical.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const cnt = (h) => (h.match(/rel="canonical"/g) || []).length;

let SEO = null; try { SEO = require('../seo'); } catch (e) {}
const home = (base, raw) => (SEO ? SEO.homeHtml(base, raw) : raw);
const BASE = 'https://dashboard.diziel.app';
const SRC = rd('public/index.html');

ok(cnt(SRC) === 1, 'public/index.html: canonical واحد بس في المصدر', cnt(SRC));
ok(!/rel="canonical"[^>]*>\s*<link rel="canonical"/.test(SRC), 'public/index.html: مفيش علامتين ورا بعض');

ok(!!SEO, 'seo.js محمّل');
{
  const out = home(BASE, SRC);
  ok(cnt(out) === 1, 'homeHtml(المصدر): canonical واحد', cnt(out));
  ok(out.indexOf('<link rel="canonical" href="' + BASE + '/">') > 0, 'homeHtml: الـcanonical على الدومين المطلوب');
  ok(out.indexOf('<link rel="canonical" href="https://diziel.com/">') === -1, 'homeHtml: الـcanonical الثابت القديم اتشال');
}
{
  const eaten = SRC.replace('<!--manifest-->', '<link rel="manifest" href="/app-manifest/site.json">');
  ok(eaten.indexOf('<!--manifest-->') === -1, 'محاكاة server.js: العلامة اتاكلت');
  ok(cnt(home(BASE, eaten)) === 1, 'homeHtml(علامة متاكلة): canonical واحد — ده اللي كان بيرجع ٠', cnt(home(BASE, eaten)));
  ok(cnt(home(BASE, SRC.replace('<!--manifest-->', ''))) === 1, 'homeHtml(علامة مشيلة): canonical واحد');
}
{
  const out = home('https://x.test', '<html><body>hi</body></html>');
  ok(cnt(out) === 1, 'من غير </head>: الـcanonical لسه بيتحط', cnt(out));
}
{
  const S = rd('seo.js');
  ok(!/replace\('<!--manifest-->', '<!--manifest-->\\n' \+ head\)/.test(S), 'seo.js: مابقاش بيحط الـhead عند العلامة');
  ok(S.indexOf(".replace('</head>', head + '\\n</head>')") > 0, 'seo.js: بيحط الـhead قبل </head>');
  const SV = rd('server.js');
  ok(SV.indexOf('SITE_MANIFEST_TAG') > 0 && SV.indexOf("homeBody.replace('<!--manifest-->', SITE_MANIFEST_TAG)") > 0,
    'server.js: مانيفست الموقع لسه بيتحط مكان العلامة');
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
