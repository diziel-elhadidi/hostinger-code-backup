'use strict';
// ============================================================================
// UJ-SEO-11 (2026-12-22) — صفحة /download: canonical + دخولها في sitemap
// العيب الحيّ: dashboard.diziel.app/download بترجع 200 من غير أي <link rel="canonical">،
// وsitemap.xml (٣٣٠ رابط) مفيهاش /download خالص.
//   node test/uj-seo-11-download.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const S = rd('server.js');
const dlLine = S.split('\n').find((l) => l.indexOf("cleanPth === '/download'") > 0) || '';
ok(dlLine.length > 0, 'مسار /download موجود في server.js');
ok(/SEO\.baseOf\(req\)/.test(dlLine) && /\/download"/.test(dlLine), 'المسار بيبني canonical من baseOf(req) + /download', dlLine.slice(0, 80));
ok(/H = H\.indexOf\('rel=\"canonical\"'\)/.test(dlLine) && /return res\.end\(H\)/.test(dlLine), 'المسار بيحط الـcanonical ويرجّع الصفحة نفسها (H)');

const SEO = rd('seo.js');
const urlsLine = SEO.split('\n').find((l) => l.indexOf('function urls()') === 0) || '';
ok(urlsLine.indexOf("'/download'") > 0, 'seo.js: /download داخل urls() اللي منها sitemap.xml');
ok(/function sitemap\(base\)[^\n]*urls\(\)/.test(SEO), 'sitemap بيتبني من نفس urls()');

// مفيش canonical على دومين بيعمل تحويل
ok(S.indexOf('https://diziel.app/download') === -1, 'مفيش canonical ثابت على diziel.app لصفحة التحميل');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
