'use strict';
// ============================================================================
// بند ٢٥٠ — صفحة الهبوط (diziel.app) › صف الخدمات الواحد اللي بيفتح على تفاصيله
//
// المطلوب: صف واحد بس فيه الخدمات، وكل خدمة بتفتح تفاصيلها. الموقع SPA والمسارات
// اللي السيرفر بيرد عليها فعلًا هي /, /track, /calculator, /apps, /terms, /privacy
// (SPA_META في server.js) + صفحات ثابتة. فأي لينك لمسار تاني = 404 على صفحة عامة.
// الاختبار بيفك مصفوفة الخدمات من المصدر ويتأكد من: العدد، إن كل خدمة ليها تفاصيل،
// وإن مفيش لينك لمسار مش موجود.
//   node test/250-services-row.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

function bodyOf(src, header) {
  const i = src.indexOf(header); if (i < 0) return null;
  const s = src.indexOf('{', i + header.length - 1); let depth = 0;
  for (let j = s; j < src.length; j++) { const ch = src[j]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (!depth) return src.slice(s, j + 1); } }
  return null;
}

// ١) صف الخدمات موجود ومركّب على صفحة الهبوط
ok(APP.indexOf('function homeServicesRow()') >= 0, 'دالة صف الخدمات موجودة');
const home = bodyOf(APP, 'async function siteHome()') || '';
ok(home.indexOf('homeServicesRow()') >= 0, 'الصف مركّب على صفحة الهبوط');

// ٢) الخدمات نفسها: بنفك المصفوفة من المصدر ونقراها كبيانات
const a = APP.indexOf('const HOME_SERVICES = [');
ok(a >= 0, 'مصفوفة الخدمات موجودة في المصدر');
let end = APP.indexOf('\n];', a);
ok(end > a, 'نهاية المصفوفة اتلقت');
const literal = APP.slice(APP.indexOf('[', a), end + 2);
let SVC = null;
try { SVC = vm.runInNewContext('(' + literal + ')'); } catch (e) { ok(false, 'المصفوفة بتتفك كـ JS سليم', e.message); }
ok(Array.isArray(SVC), 'الخدمات مصفوفة');
ok(SVC.length >= 4 && SVC.length <= 8, 'صف واحد بعدد خدمات معقول', SVC.length);

const titles = new Set();
for (const s of (SVC || [])) {
  ok(!!s.t && !!s.s, 'خدمة لها عنوان وسطر مختصر: ' + s.k);
  ok(typeof s.d === 'string' && s.d.length > 30, 'لها وصف تفصيلي (اللي بيتفتح): ' + s.t);
  ok(Array.isArray(s.li) && s.li.length >= 2, 'لها نقاط تفاصيل: ' + s.t);
  titles.add(s.t);
}
ok(titles.size === (SVC || []).length, 'مفيش خدمة مكررة');

// ٣) اللينكات: بس المسارات اللي السيرفر بيرد عليها فعلًا
const spa = new Set();
const m = SERVER.match(/const SPA_META = \{([\s\S]*?)\n  \};/);
ok(!!m, 'SPA_META اتقرت من server.js');
if (m) for (const k of m[1].matchAll(/'(\/[a-z-]*)':/g)) spa.add(k[1]);
spa.add('/'); spa.add('/download');
ok(spa.size >= 4, 'مسارات SPA المعروفة اتجمعت', [...spa].join(' '));
for (const s of (SVC || [])) {
  if (s.href == null) { ok(Array.isArray(s.li) && s.li.length >= 2, 'خدمة بدون صفحة منفصلة: تفاصيلها في نفس الصفحة (' + ((s.li || []).length) + ' نقطة): ' + s.t); continue; }
  ok(spa.has(s.href), 'لينك الخدمة على مسار موجود فعلًا: ' + s.t + ' → ' + s.href);
  ok(!!s.hrefT, 'لينك الخدمة ليه نص زرار: ' + s.t);
}

// ٤) الفتح نفسه: كل خدمة زرار بيعلّم aria-expanded وبيحط تفاصيلها في حاوية واحدة
const fn = bodyOf(APP, 'function homeServicesRow()') || '';
ok(/'aria-expanded'/.test(fn), 'الأزرار بتعلّم aria-expanded');
ok(/det\.replaceChildren\(/.test(fn), 'التفاصيل بتتحط في حاوية واحدة تحت الصف');
ok(/HOME_SERVICES\.map\(/.test(fn), 'الصف مبني من نفس المصفوفة');
ok((fn.match(/aria-expanded/g) || []).length >= 2, 'aria-expanded بيتحدث عند الفتح والقفل');

console.log(fails ? '\nFAILED 250 — ' + fails + ' فحص' : '\nOK 250 — كل الفحوصات نجحت');
process.exit(fails ? 1 : 0);
