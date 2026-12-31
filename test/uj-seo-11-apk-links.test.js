// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
'use strict';
// test/uj-seo-11-apk-links.test.js — UJ-SEO-11
//
// تاريخ البند: توحيد لينكات تحميل الملفات على diziel.com بدل dashboard.diziel.app (٢٢ ديسمبر).
// ٢٠٢٦-١٢-٣١ (قرار محمد عبر Main: «مش عاوز ملفات الـapk، كل التوجيه على جوجل بلاي»):
// البند اتقفل نهائيًا — مفيش لينكات ملفات تطبيقات على أي نطاق، والزرار الوحيد لكل تطبيق هو صفحة المتجر.
// الفحص القديم (لينكات على .com) بقى فحصًا عكسيًا: صفر لينك .apk في public/ وفي doccenter.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

function walk(dir, out) {
  for (const it of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) { if (it.name !== 'node_modules') walk(p, out); continue; }
    if (/\.(html|js)$/.test(it.name)) out.push(p);
  }
  return out;
}
const files = walk(path.join(ROOT, 'public'), []);
try { files.push(path.join(ROOT, 'doccenter.js')); } catch (e) { /* اختياري */ }

const apkLinks = [];
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  const hits = t.match(/https?:\/\/[^"'\s]*\.apk|["'(]\/download\/apk\/[^"'\s]*/g) || [];
  if (hits.length) apkLinks.push(path.relative(ROOT, f) + ' :: ' + hits.slice(0, 3).join(' '));
}
ok(apkLinks.length === 0, 'مفيش أي لينك ملف تطبيق (apk) في أي صفحة أو في doccenter', apkLinks.slice(0, 5).join(' | '));

const storePages = [];
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  if (/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.(client|staff|partner)/.test(t)) storePages.push(path.relative(ROOT, f));
}
ok(storePages.length >= 8, 'صفحات التطبيقات بتوجّه على Google Play', 'count=' + storePages.length);
ok(storePages.some((f) => /site-preview[\\/]prerender[\\/]ar[\\/]apps\.html$/.test(f)), 'صفحة التطبيقات العربية من ضمنهم');
ok(storePages.some((f) => /site-preview[\\/]prerender[\\/]en[\\/]apps\.html$/.test(f)), 'صفحة التطبيقات الإنجليزية من ضمنهم');
ok(fs.readFileSync(path.join(ROOT, 'public/site-preview/prerender/ar/apps.html'), 'utf8').indexOf('https://play.google.com/store/apps/details?id=app.diziel.client') > 0, 'لينك العميل على المتجر');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
