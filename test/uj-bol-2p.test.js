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

// ٢) الشروط: جدول سطر واحد بخليتين (ينقسم بين الصفحات) بدل أعمدة CSS
ok(/<table class="terms2"><tr><td class="tc">\$\{termsHtml\(0, _th\)\}<\/td><td class="tc">\$\{termsHtml\(_th, terms\.length\)\}/.test(BOL), 'الشروط في جدول خليتين: الأولى من 0 للنص والتانية للنص للآخر');
ok(/const _th = Math\.ceil\(terms\.length \/ 2\)/.test(BOL), 'النص محسوب من طول القائمة (مش رقم ثابت)');
ok(/const termsHtml = \(from, to\) => terms\.slice\(from, to\)\.map\(\(t, k\) => `<div class="term"><b>\$\{from \+ k \+ 1\}/.test(BOL), 'الترقيم متصل بين الخليتين (from + k + 1)');
ok(!/column-count/.test(BOL), 'مفيش أعمدة CSS في الشروط (ما بتنقسمش بين الصفحات في كروم)');
ok(/\.terms2 \.tc\{width:50%;vertical-align:top;padding:0\}/.test(BOL), 'الخليتين بنص النص بالظبط (نفس شكل العمودين)');
ok(/\.terms2 \.tc \+ \.tc\{padding-inline-start:5mm\}/.test(BOL), 'نفس الفراغ 5mm بين العمودين');
ok(/\.terms2,\.terms2 tbody,\.terms2 tr,\.terms2 td\{break-inside:auto/.test(BOL), 'الخليتين مسموح لهم ينقسموا بين الصفحات');
// مفيش بند ضاع: الخليتين بيغطوا القائمة كلها
ok(/termsHtml\(0, _th\)[\s\S]{0,80}termsHtml\(_th, terms\.length\)/.test(BOL), 'المدى بيتغطى كامل: 0→_th و_th→النهاية');

// ٣) الفوتر بيقول «من 2» — والواقع بقى ٢ فعلًا
ok((BOL.match(/صفحة \$\{page\} من 2/g) || []).length === 1, 'الفوتر بيطبع «صفحة X من 2»');
// ٤) إقرار التضامن لسه على الصفحة التانية قبل الشروط
const p2 = BOL.slice(BOL.indexOf('const page2 ='), BOL.indexOf('const TST_BAR'));
ok(/\$\{jointSec\}/.test(p2), 'إقرار التضامن لسه في الصفحة ٢');
ok(p2.indexOf('${secs.slice(splitIdx)') < p2.indexOf('${jointSec}'), 'الأقسام المنقولة قبل إقرار التضامن (ترتيب مقروء)');

// ٥) ملاحظة المحامي جوّه بلوك الشروط (مش بلوك لوحده) — بلوك لوحده كان بيعمل صفحة تالتة شبه فاضية
const termsBlock = BOL.slice(BOL.indexOf('<table class="terms2">'), BOL.indexOf('</table>', BOL.indexOf('<table class="terms2">')));
ok(/class="lawyer"/.test(termsBlock), 'ملاحظة المحامي جوّه جدول الشروط (الخلية التانية)');
const afterTerms = BOL.slice(BOL.indexOf('<table class="terms2">'), BOL.indexOf('const TST_BAR'));
ok((afterTerms.match(/class="lawyer"/g) || []).length === 1, 'ملاحظة المحامي مش متكررة بره الشروط كمان');
ok(!/\/\* UJ-BOL-2P/.test(afterTerms), 'مفيش تعليق كود بيتطبع على البوليصة');

console.log('\nuj-bol-2p: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
