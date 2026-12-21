'use strict';
// ============================================================================
// بنود البوليصة المطبوعة = بنود الكتالوج (مفيش بند بيتشال)
//   node test/bol-print-terms.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { termsFor } = require('../bolterms');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const CAT = { 'AGR-C-v3.1': [['الأدوار', 'أ'], ['المسؤولية والتأمين', 'ب'], ['التحميل والتفريغ والانتظار', 'ج'], ['التأخير', 'د'], ['العجز والتلف', 'هـ'], ['السداد', 'و'], ['مدة الاتفاق', 'ز'], ['التعديل والتحقق', 'ح']] };

ok(termsFor('AGR-C-v3.1', '', CAT).length === 8, 'الكتالوج كامل بدون تذكرة وزن (٨)');
ok(termsFor('AGR-C-v3.1', null, CAT).length === 8, 'null ما ينقصش بنود');
ok(termsFor('AGR-C-v3.1', 'نص التذكرة', CAT).length === 9, 'التذكرة تتضاف مش تستبدل (٩)');
ok(termsFor('AGR-C-v3.1', 'نص التذكرة', CAT)[1][0] === 'الأدوار', 'الكتالوج لسه في مكانه بعد التذكرة');
ok(termsFor('AGR-C-v3.1', '   ', CAT).length === 8, 'تذكرة فاضية ما تضيفش بند');
ok(termsFor('غير موجود', 'س', CAT).length === 1, 'اتفاق مجهول = التذكرة بس، مش انهيار');
ok(termsFor('AGR-C-v3.1', '', null).length === 0, 'بدون كتالوج مايكسرش');

const BOL = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok(/termsFor\(/.test(BOL), 'bol.js بيستخدم termsFor');
ok(!/\? \[\['المسؤولية عن البضاعة', _wtPrinted\]\] :/.test(BOL), 'مفيش استبدال للكتالوج بتذكرة الوزن');
ok(/const terms = BT\.termsFor\(/.test(BOL), 'بناء البنود من termsFor مباشرة');
ok(!/\.page\{height:297mm !important;min-height:297mm;overflow:hidden/.test(BOL), 'صفحة الطباعة مش مقفولة على ارتفاع ثابت (مايقصّش التوقيعات)');
ok(/\.page\{height:auto !important/.test(BOL), 'صفحة الطباعة بتنساب');
const src = BOL.slice(BOL.indexOf('const TERMS = {'), BOL.indexOf("'AGR-S-v2.1': ["));
ok((src.match(/^\s{4}\['/gm) || []).length === 8, 'كتالوج AGR-C-v3.1 فيه ٨ بنود في المصدر', (src.match(/^\s{4}\['/gm) || []).length + '');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
