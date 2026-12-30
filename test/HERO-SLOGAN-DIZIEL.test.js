'use strict';
// HERO-SLOGAN-DIZIEL — أمر محمد ٣٠/١٢ ١٠:١٥: شيل «شحنتك لها طريق. إحنا بنوصلها لآخره.» من هيرو الموقع،
// وحط مكانها الشعار «معًا نحو نقل أذكى» / "Together toward smarter freight".
const named = require('./_named')('HERO-SLOGAN-DIZIEL');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const FILES = [
  'public/site-preview/prerender/ar.html',
  'public/site-preview/search-index.json',
  'public/site-preview-v1/prerender/ar.html',
  'public/site-preview-v1/search-index.json',
];
const BANNED = 'شحنتك لها طريق';
const SLOGAN = 'معًا نحو نقل أذكى';
try {
  for (const f of FILES) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) { named.ok(false, 'الملف موجود: ' + f); continue; }
    const t = fs.readFileSync(p, 'utf8');
    named.ok(t.indexOf(BANNED) === -1, 'مفيش الجملة المحظورة في ' + f);
    named.ok(t.indexOf(SLOGAN) !== -1, 'الشعار موجود في ' + f);
  }
  const js = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  named.ok(js.indexOf(BANNED) === -1, 'مفيش الجملة المحظورة في app.js');
  named.done();
} catch (e) { named.ok(false, 'الفحص وقع', String(e && e.message || e)); named.done(); }
