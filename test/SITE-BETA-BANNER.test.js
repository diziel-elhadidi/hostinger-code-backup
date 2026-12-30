'use strict';
// SITE-BETA-BANNER — أمر محمد ٣٠/١٢ ١٠:١٥: بانر «نسخة تجريبية» فوق الهيدر، في الفلو مش fixed،
// عربي وإنجليزي، متجاوب — في كل صفحات الموقع المنشورة.
const named = require('./_named')('SITE-BETA-BANNER');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..', 'public/site-preview');
const AR = 'الموقع تحت التجربة', EN = 'This site is in beta. Features are being added and improved.';
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}
try {
  const pages = walk(ROOT, []);
  const missing = [], wrongLang = [], afterHeader = [];
  for (const p of pages) {
    const t = fs.readFileSync(p, 'utf8');
    const i = t.indexOf('class="dz-beta-bar"');
    if (i === -1) { missing.push(path.relative(ROOT, p)); continue; }
    const lang = (/<html[^>]*lang="([a-zA-Z-]+)"/.exec(t) || [])[1];
    const isEn = (lang || '').slice(0, 2).toLowerCase() === 'en';
    const body = t.slice(i, i + 400);
    if (isEn ? !body.includes(EN) : !body.includes(AR)) wrongLang.push(path.relative(ROOT, p));
    const hdr = t.indexOf('lx-head');
    if (hdr !== -1 && hdr < i) afterHeader.push(path.relative(ROOT, p));
  }
  named.ok(pages.length > 40, 'لقيت صفحات الموقع (' + pages.length + ')');
  named.ok(missing.length === 0, 'البانر موجود في كل صفحة', missing.slice(0, 3));
  named.ok(wrongLang.length === 0, 'لغة البانر مطابقة لغة الصفحة', wrongLang.slice(0, 3));
  named.ok(afterHeader.length === 0, 'البانر فوق الهيدر في كل صفحة', afterHeader.slice(0, 3));
  const one = fs.readFileSync(path.join(ROOT, 'prerender/ar.html'), 'utf8');
  const css = one.slice(one.indexOf('dz-beta-banner-css'), one.indexOf('</style>', one.indexOf('dz-beta-banner-css')));
  named.ok(!/position:\s*fixed/.test(css), 'البانر في الفلو مش fixed');
  named.ok(/height:40px/.test(css) && /min-width:768px/.test(css) && /height:56px/.test(css), 'ارتفاع ٤٠ موبايل / ٥٦ ديسكتوب');
  named.ok(/var\(--ink/.test(css) && /var\(--brand/.test(css) && /var\(--bg/.test(css), 'بيستخدم توكِنات الموقع نفسها');
  named.done();
} catch (e) { named.ok(false, 'الفحص وقع', String(e && e.message || e)); named.done(); }
