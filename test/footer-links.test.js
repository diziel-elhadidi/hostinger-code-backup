'use strict';
// ============================================================================
// حارس لينكات الموقع العامة — كل لينك في الهيدر والفوتر لازم السيرفر يرد عليه فعلًا
//
// اللي حصل (2026-12-18): فوتر الموقع كان فيه ٧ لينكات على مسارات مفيش حاجة بترد عليها
// (/cargo · /heavy-transport-egypt · /international · /trucks · /prices · /routes · /faq)
// — الزائر بيدوس على 404 من صفحة الهبوط. السيرفر بيرد على مسارات الـ SPA (SPA_META في
// server.js) + أي ملف .html موجود في public + /download.
//   node test/footer-links.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// المسارات اللي السيرفر بيرد عليها فعلًا
const served = new Set(['/', '/download']);
const meta = SERVER.match(/const SPA_META = \{([\s\S]*?)\n  \};/);
ok(!!meta, 'SPA_META اتقرت من server.js');
if (meta) for (const m of meta[1].matchAll(/'(\/[a-z-]*)':/g)) served.add(m[1]);
for (const f of fs.readdirSync(path.join(ROOT, 'public'))) if (/\.html$/.test(f)) served.add('/' + f);
// خرطة الملفات الثابتة في server.js: pth === '/privacy' ? '/privacy.html' : ...
for (const m of SERVER.matchAll(/pth === '(\/[^']*)' \? '([^']+)'/g)) {
  const target = m[2].replace(/^\//, '');
  try { if (fs.existsSync(path.join(ROOT, 'public', target))) served.add(m[1]); } catch (e) {}
}
ok(served.size >= 6, 'قايمة المسارات المخدومة اتبنت', [...served].join(' '));

// كل لينك داخلي في الفوتر والهيدر والاختصارات
function bodyOf(src, header) {
  const i = src.indexOf(header); if (i < 0) return '';
  const s = src.indexOf('{', i + header.length - 1); let depth = 0;
  for (let j = s; j < src.length; j++) { const ch = src[j]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (!depth) return src.slice(s, j + 1); } }
  return '';
}
const zones = {
  'الفوتر (siteFoot)': bodyOf(APP, 'function siteFoot(pub)'),
  'الهيدر (siteTop)': bodyOf(APP, 'function siteTop(pub = S.pub || {})'),
  'اختصارات الموبايل (siteDock)': bodyOf(APP, 'function siteDock(pub)')
};
const navLine = (APP.match(/const SITE_NAV = \[[\s\S]*?\];/) || [''])[0];
ok(!!navLine, 'SITE_NAV اتقرا');

const links = [];
for (const [zone, body] of Object.entries(zones)) {
  ok(body.length > 50, 'منطقة اتقرت: ' + zone);
  for (const m of body.matchAll(/\bL\('([^']+)'/g)) links.push([zone, m[1]]);
  for (const m of body.matchAll(/href: '([^']+)'/g)) links.push([zone, m[1]]);
}
for (const m of navLine.matchAll(/\['([^']+)',/g)) links.push(['SITE_NAV', m[1]]);
ok(links.length >= 8, 'لينكات الموقع اتجمعت', links.length);

const external = (p) => /^(https?:|tel:|mailto:|#)/.test(p);
let checked = 0;
for (const [zone, href] of links) {
  if (external(href)) continue;
  checked++;
  ok(served.has(href), 'لينك مخدوم: ' + zone + ' → ' + href);
}
ok(checked >= 8, 'عدد اللينكات الداخلية المفحوصة', checked);

// اللي اتشال النهاردة مايرجعش بالغلط
const removed = ['/cargo', '/heavy-transport-egypt', '/international', '/trucks', '/prices', '/routes', '/faq'];
for (const p of removed) {
  const inFoot = zones['الفوتر (siteFoot)'].indexOf("'" + p + "'") >= 0;
  const inNav = navLine.indexOf("'" + p + "'") >= 0;
  ok(!inFoot && !inNav, 'مش راجع في الفوتر/الهيدر: ' + p);
}

console.log(fails ? '\nFAILED footer — ' + fails + ' فحص' : '\nOK footer — كل اللينكات بتوصل');
process.exit(fails ? 1 : 0);
