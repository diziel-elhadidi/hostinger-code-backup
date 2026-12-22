'use strict';
// test/uj-bol-2p.test.js — البوليصة ٣ صفحات وصفحة ٢ شبه فاضية
// السبب: كل أقسام البوليصة كانت بتتحط على الصفحة الأولى (splitIdx محسوب ومش مستخدم)،
// فقسم «تسليم البضاعة» والأجرة والتوقيعات كانوا بيفيضوا على صفحة ٢ ويسبوا باقيها فراغ،
// والشروط كانت بتتطبع عمود واحد بخط 12.8px فتاخد صفحة كاملة لوحدها ⇒ ٣ صفحات.
const fs = require('node:fs'), path = require('node:path');
const BOL = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

// ١) الأقسام اتقسمت على صفحتين (ومفيش قسم اتشال)
ok(/\$\{secs\.slice\(0, splitIdx\)\.join\(''\)\}/.test(BOL), 'الصفحة ١ فيها الأقسام الأولى بس (secs.slice(0, splitIdx))');
ok(/\$\{secs\.slice\(splitIdx\)\.join\(''\)\}/.test(BOL), 'باقي الأقسام اتنقلت الصفحة ٢ (secs.slice(splitIdx))');
ok(!/\$\{secs\.join\(''\)\}/.test(BOL), 'مفيش مكان بيحط كل الأقسام على صفحة واحدة');
const pushes = (BOL.match(/secs\.push\(/g) || []).length;
ok(pushes >= 8, 'عدد الأقسام زي ما هو (' + pushes + ') — مفيش قسم اتشال من الكود');

// ٢) الشروط في الطباعة عمودين
const printCss = BOL.slice(BOL.indexOf('@media print{', BOL.indexOf('.gate-print{display:none}')));
const termsRule = printCss.match(/\.terms\{column-count:(\d+);column-gap:([^}]*)\}/);
ok(!!termsRule, 'لقينا قاعدة .terms في الطباعة');
ok(termsRule && termsRule[1] === '2', 'الشروط بتتطبع في عمودين (كانت عمود واحد)', termsRule && termsRule[1]);
const termFont = printCss.match(/\.term\{font-size:([\d.]+)px/);
ok(!!termFont && parseFloat(termFont[1]) <= 9, 'خط البنود في الطباعة ≤ 9px (كان 12.8px = صفحة كاملة)', termFont && termFont[1]);
ok(!/\.terms\{column-count:1/.test(printCss), 'مفيش عمود واحد للشروط في الطباعة');

// ٣) الفوتر بيقول «من 2» — والواقع بقى ٢ فعلًا
ok((BOL.match(/صفحة \$\{page\} من 2/g) || []).length === 1, 'الفوتر بيطبع «صفحة X من 2»');
// ٤) إقرار التضامن لسه على الصفحة التانية قبل الشروط
const p2 = BOL.slice(BOL.indexOf('const page2 ='), BOL.indexOf('const TST_BAR'));
ok(/\$\{jointSec\}/.test(p2), 'إقرار التضامن لسه في الصفحة ٢');
ok(p2.indexOf('${secs.slice(splitIdx)') < p2.indexOf('${jointSec}'), 'الأقسام المنقولة قبل إقرار التضامن (ترتيب مقروء)');

// ٥) ملاحظة المحامي جوّه بلوك الشروط (مش بلوك لوحده) — بلوك لوحده كان بيعمل صفحة تالتة شبه فاضية
const termsDiv = BOL.match(/<div class="terms">([\s\S]*?)<\/div>\s*<\/div>/);
ok(!!termsDiv && /class="lawyer"/.test(termsDiv[1]), 'ملاحظة المحامي جوّه بلوك الشروط');
const afterTerms = BOL.slice(BOL.indexOf('<div class="terms">'), BOL.indexOf('const TST_BAR'));
ok((afterTerms.match(/class="lawyer"/g) || []).length === 1, 'ملاحظة المحامي مش متكررة بره الشروط كمان');
ok(!/\/\* UJ-BOL-2P/.test(afterTerms), 'مفيش تعليق كود بيتطبع على البوليصة');

console.log('\nuj-bol-2p: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
