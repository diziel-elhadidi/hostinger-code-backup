'use strict';
// ============================================================================
// test/old-landline-4-pages.test.js — OLD-LANDLINE-4-PAGES (صف ٣٢٩١)
//   العيب: رقم الأرضي القديم 02 33367605 لسه في ٤ صفحات عامة عربي بدل 01000192313.
//   الفحص بيقرا **الصفحات المنشورة نفسها** (HTML) ويتأكد إن الرقم القديم مش موجود،
//   وإن لينك الاتصال والرقم المعروض والـJSON-LD كلهم على الرقم الصح.
//   التشغيل: node test/old-landline-4-pages.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

const PAGES = ['ar/freight-egypt', 'ar/international', 'ar/multi-truck', 'ar/refrigerated'];
const OLD = '33367605', NEW_LOCAL = '01000192313', NEW_INTL = '+201000192313';

for (const p of PAGES) {
  const f = path.join(ROOT, 'public', p, 'index.html');
  const html = fs.readFileSync(f, 'utf8');
  ok(html.indexOf(OLD) < 0, p + ' — الرقم القديم اتشال من الصفحة', (html.match(/[^\s">]*33367605[^\s"<]*/) || [])[0]);
  ok(html.indexOf('tel:' + NEW_INTL) >= 0, p + ' — لينك الاتصال على الرقم الصح', (html.match(/tel:[^"]+/) || [])[0]);
  ok(html.indexOf(NEW_LOCAL) >= 0, p + ' — الرقم المعروض 01000192313', html.indexOf(NEW_LOCAL));
  ok(html.indexOf('"telephone":"' + NEW_INTL + '"') >= 0, p + ' — JSON-LD على الرقم الصح');
}

// مفيش صفحة تانية في الموقع فيها الرقم القديم
const walk = (dir, out) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const fp = path.join(dir, e.name); if (e.isDirectory()) { if (/node_modules|\.git/.test(e.name)) continue; walk(fp, out); } else if (/\.html$/i.test(e.name)) out.push(fp); } return out; };
const all = walk(path.join(ROOT, 'public'), []);
const offenders = all.filter((f) => fs.readFileSync(f, 'utf8').indexOf(OLD) >= 0).map((f) => path.relative(ROOT, f));
ok(offenders.length === 0, 'مفيش أي صفحة تانية في public فيها الرقم القديم', offenders.join(', '));

console.log('\nOLD-LANDLINE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
