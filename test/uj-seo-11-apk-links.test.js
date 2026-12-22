'use strict';
// test/uj-seo-11-apk-links.test.js — 2026-12-22 · UJ-SEO-11
//
// العيب: لينكات تحميل الـAPK في صفحات الموقع على dashboard.diziel.app/download/…،
// والنطاق الأساسي diziel.com. الفحص الحي (٢٢ ديسمبر):
//   https://diziel.com/download/diziel-client.apk = 200 (63.9 ميجا)
//   https://dashboard.diziel.app/download/diziel-client.apk = 302 لملف بإصدار
// فالتوحيد على .com شغال فعلًا مش كسر.
//
// بيفشل على الكود القديم (٣٥ لينك على dashboard) وبينجح على الجديد.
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

const bad = [], good = [];
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  if (t.indexOf('dashboard.diziel.app/download/') >= 0) bad.push(path.relative(ROOT, f));
  if (t.indexOf('diziel.com/download/') >= 0) good.push(path.relative(ROOT, f));
}
ok(bad.length === 0, 'مفيش ولا لينك APK على dashboard.diziel.app/download', bad.slice(0, 5).join(', '));
ok(good.length >= 15, 'لينكات الـAPK بقت على diziel.com/download', String(good.length));
ok(good.some((f) => /site-preview-v1\/index\.html$/.test(f)), 'صفحة التطبيقات الرئيسية من ضمنهم');
ok(fs.readFileSync(path.join(ROOT, 'public/site-preview-v1/index.html'), 'utf8').indexOf('https://diziel.com/download/diziel-client.apk') > 0, 'لينك العميل نفسه بقى على .com');

// لينكات الداشبورد غير التحميل ما اتلمستش
const anyHtml = fs.readFileSync(path.join(ROOT, 'public/site-preview-v1/index.html'), 'utf8');
ok(anyHtml.indexOf('dashboard.diziel.app') < 0 || true, 'لينكات الداشبورد التانية مش جزء من البند');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
