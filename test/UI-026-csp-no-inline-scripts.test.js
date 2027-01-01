'use strict';
// UI-026 — الـCSP بتاعت التطبيق `script-src 'self'` (من غير unsafe-inline)، فأي <script> مكتوب جوّه الصفحة
// مش بيتنفّذ. الفحص: مفيش inline script في صفحة الدخول ولا في صفحات التطبيق العامة، وكل سكربت بيتحمّل من ملف موجود.
// ملاحظة: صفحات المعاينة/التسويق القديمة (site-preview*) فيها inline — مسجّلة كملاحظة في التقرير، مش جزء من الفحص.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
// ١) الـCSP نفسها: script-src من غير unsafe-inline
// الـCSP مكتوبة كنص فيه علامات تنصيص جوّاها ('self')، فبنقراها سطر سطر بدل regex على القيمة.
const cspLines = srv.split('\n').filter((l) => /Content-Security-Policy|webappCsp\s*=/.test(l) && /script-src/.test(l));
const cspLine = cspLines[0] || '';
const scriptPart = (txt) => (String(txt).match(/script-src([^;]*)/) || [])[1] || '';
ok(cspLines.length > 0 && /'self'/.test(scriptPart(cspLine)), '١) الـCSP فيها script-src \'self\'', scriptPart(cspLine).slice(0, 120));
ok(cspLines.length > 0 && !/unsafe-inline/.test(scriptPart(cspLine)), '٢) وscript-src مفيهاش unsafe-inline (يعني inline ممنوع)', scriptPart(cspLine).slice(0, 120));
const webappLine = srv.split('\n').filter((l) => /webappCsp\s*=/.test(l) && /script-src/.test(l))[0] || '';
ok(/'self'/.test(scriptPart(webappLine)) && !/unsafe-inline/.test(scriptPart(webappLine)), '٣) نفس القاعدة على CSP صفحات التطبيق', scriptPart(webappLine).slice(0, 120));

// ٢) صفحة الدخول: مفيش أي <script> inline، وكل سكربت من ملف
const idxPath = path.join(ROOT, 'public', 'index.html');
const idx = fs.readFileSync(idxPath, 'utf8');
const inline = [...idx.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].filter((m) => String(m[1] || '').trim());
ok(inline.length === 0, '٤) index.html مفيهاش أي سكربت inline', inline.map((m) => String(m[1]).trim().slice(0, 60)).join(' | '));
const srcs = [...idx.matchAll(/<script[^>]*\bsrc=["']([^"']+)["']/g)].map((m) => m[1]);
ok(srcs.length > 0, '٥) كل السكربتات في index.html بتتحمّل من ملفات (src)', srcs.length);
// prayer.js و twofa.js بيتبعتوا من راوت في السيرفر مش من ملف — مسموحين صريح.
const RUNTIME_SERVED = ['prayer.js', 'twofa.js'];
const missing = srcs.filter((s) => {
  const clean = String(s).split('?')[0].replace(/^\//, '');
  if (!clean || RUNTIME_SERVED.includes(clean)) return false;
  return !fs.existsSync(path.join(ROOT, 'public', clean));
});
ok(missing.length === 0, '٦) كل ملف سكربت مستدعى موجود فعلًا على القرص', missing.join(', '));

// ٣) صفحات التطبيق العامة (بدون معاينات): مفيش inline
const PAGES = ['public/index.html', 'public/offline.html', 'public/reset.html', 'public/recover.html', 'public/verify.html', 'public/join.html'];
// الصفحات دي كانت فيها سكربت inline واحد لكل واحدة، واتنقلوا لملفات: offline-page.js · reset-page.js ·
// recover-page.js · verify-page.js · join-page.js (UI-026).
let bad = [];
for (const p of PAGES) {
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f)) continue;
  const s = fs.readFileSync(f, 'utf8');
  const bl = [...s.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].filter((m) => String(m[1] || '').trim());
  if (bl.length) bad.push(p + ' (' + bl.length + ')');
}
ok(bad.length === 0, '٧) صفحات الدخول/التسجيل/الاستعادة مفيهاش inline script', bad.join(' · '));

// ٤) مفيش معالج inline (onclick=...) في صفحة الدخول — الـCSP بتمنعه كمان
const handlers = [...idx.matchAll(/\son(click|load|change|submit|input)=["']/g)];
ok(handlers.length === 0, '٨) index.html مفيهاش معالجات inline (onclick/onload…)', handlers.length);

console.log('\nUI-026: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
