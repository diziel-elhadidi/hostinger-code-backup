// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
// بند SEO-CANON-FIX — PUBLIC_HOST/PUBLIC على سطر مستقل والكانونيكال على diziel.com (seo.js:580-583). متحقق على برود 3c375fa7 كمان.
'use strict';
// test/uj-seo-canon-01.test.js — 2026-12-22 · UJ-SEO-CANON-01
//
// العيب: الريبو كان بيقول canonical على diziel.app، والحى بيقول diziel.com (تحقق حي ٢٢ ديسمبر:
// diziel.app بيعمل 301 لـdiziel.com، وrobots.txt وsitemap.xml على diziel.com).
// يعني أول نشر من الريبو كان هيرجّع الـcanonical للدومين الغلط تاني.
// الإصلاح: الدومين الأساسي في seo.js بقى diziel.com، وكل canonical/hreflang/og في الصفحات اتحوّل.
//
// بيفشل على الكود القديم (seo.js على .app، و١٠٧٠ إشارة .app في public) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ---- ١) الدومين الأساسي في seo.js ----
const seo = fs.readFileSync(path.join(ROOT, 'seo.js'), 'utf8');
const pub = (seo.match(/const PUBLIC = \(process\.env\.SITE_URL \|\| '([^']+)'\)/) || [])[1];
ok(pub === 'https://diziel.com', 'الدومين الأساسي الافتراضي diziel.com', String(pub));

// ---- ٢) مفيش canonical على .app في أي صفحة أو سكربت في public ----
function walk(dir, out) {
  for (const it of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) { if (it.name !== 'node_modules' && it.name !== 'app') walk(p, out); continue; }
    if (/\.(html|js)$/.test(it.name)) out.push(p);
  }
  return out;
}
const files = walk(path.join(ROOT, 'public'), []);
ok(files.length > 100, 'عدد الصفحات/السكربتات المفحوصة', String(files.length));
const bad = [];
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  if (t.indexOf('https://diziel.app') >= 0) bad.push(path.relative(ROOT, f));
}
ok(bad.length === 0, 'مفيش أي https://diziel.app في public', bad.slice(0, 5).join(', '));

// ---- ٣) canonical/hreflang على .com في عيّنات ----
for (const rel of ['templates/legal/privacy.html', 'public/en/privacy.html', 'public/site-preview/index.html', 'public/site-preview/prerender/ar.html']) {
  let t = ''; try { t = fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch (e) { t = ''; }
  if (!t) { ok(true, rel + ' مش موجود — متخطى'); continue; }
  const m = t.match(/<link rel="canonical" href="([^"]+)"/);
  ok(!m || m[1].indexOf('diziel.com') > 0, rel + ': canonical على .com', m && m[1]);
}

// ---- ٤) لينكات التطبيقات (٢٠٢٦-١٢-٣١: مفيش ملفات تطبيقات — كل التوجيه على Google Play) ----
// الفحص بقى عكسيًا: صفحة التطبيقات فيها لينكات المتجر، ومفيش أي لينك ملف .apk.
const anyHtml = fs.readFileSync(path.join(ROOT, 'public/site-preview/index.html'), 'utf8');
const storeLinks = [...anyHtml.matchAll(/https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.[a-z]+/g)].map((m) => m[0]);
const apks = [...anyHtml.matchAll(/https?:\/\/[^"'\s]*\.apk/g)].map((m) => m[0]);
ok(apks.length === 0, 'مفيش أي لينك ملف تطبيق في الصفحة', apks.join(' '));
ok(storeLinks.length >= 2, 'صفحة التطبيقات بتوجّه على Google Play (بند UJ-SEO-11 منفصل)', storeLinks.join(' '));

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
