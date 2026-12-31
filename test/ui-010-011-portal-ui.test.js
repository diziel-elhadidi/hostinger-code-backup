'use strict';
// test/ui-010-011-portal-ui.test.js — 2026-12-22 · UI-010 + UI-011
// UI-010: البوابة كانت بترسم شريطين جانبيين على جريد عمودين (236px + الباقي) → المحتوى ينزل تحت على الديسكتوب.
// UI-011: السعر كان بيظهر رقم واحد مع إن السيرفر بيرجّع نطاق (low/high) لما spread>0.
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
const pricing = fs.readFileSync(path.join(ROOT, 'pricing.js'), 'utf8');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const shell = (() => { const i = app.indexOf('function portalShell(cur, ...body)'); const j = app.indexOf('\nfunction portalPlacesPaneMerged', i); return i < 0 ? '' : app.slice(i, j > i ? j : i + 6000); })();
ok(shell.length > 500, 'portalShell موجود');
ok((shell.match(/class: 'dz-rail'/g) || []).length === 1, 'شريط جانبي واحد بس في البوابة', (shell.match(/class: 'dz-rail'/g) || []).length);
ok(shell.indexOf("link(['roles', 'الأدوار والصلاحيات', 'user'])") > 0, 'رابط «الأدوار والصلاحيات» اندمج في الشريط الأول');
ok(/Array\.isArray\(hm\.roles\)\s*&&\s*hm\.roles\.length\s*>\s*1/.test(shell), 'الرابط بيظهر لما المستخدم له أكتر من دور');
ok(/\.dz-wrap\{display:grid;grid-template-columns:236px minmax\(0,1fr\)/.test(css), 'الجريد عمودين — فشريط واحد بس هو الصح');

ok(pricing.indexOf('out.low') > 0 && pricing.indexOf('out.high') > 0, 'السيرفر بيرجّع نطاق low/high لما spread>0');
ok(app.indexOf('priceRange = (q.low != null && q.high != null') > 0, 'الواجهة بتقرا النطاق من رد التسعير');
ok(app.indexOf("'السعر الاسترشادي قبل الضريبة: من '") > 0, 'الواجهة بتعرض «من … إلى …»');
ok(app.indexOf("'أوافق على النطاق *'") > 0, 'زرار الموافقة بيقول «النطاق» لما فيه نطاق');

console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
