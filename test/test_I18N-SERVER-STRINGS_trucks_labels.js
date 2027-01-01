'use strict';
// ============================================================================
// I18N-SERVER-STRINGS — نصوص السيرفر الظاهرة لازم تبقى في القاموس.
//
//   العيب اللي كشفه: `compute.js:274` بيبعت «ناقص المالك» كقيمة ظاهرة لحالة فحص
//   العربية، ومكانش لها ترجمة — فشاشة العربيات بالإنجليزي كانت هتوري العربي الخام.
//
//   التيست:
//     ١) كل نص عربي ظاهر في سطر فحص العربية/نوع الجسم/الرخصة الناقصة له ترجمة.
//     ٢) القديم «ناقص المورد» لسه مكانه (محدش شاله).
//     ٣) الحارس الجديد بيمسك أي نص عربي جديد مالوش ترجمة — مقيس على مقتطف مصنوع.
//   node test/test_I18N-SERVER-STRINGS_trucks_labels.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const COMPUTE = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
const win = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'))(win);
const EN = win.I18N_EN || {};
const GUARD = require(path.join(ROOT, 'scripts', 'i18n-server-strings.js'));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };
const has = (s) => Object.prototype.hasOwnProperty.call(EN, s) && String(EN[s]).trim() !== '';

// ١) نصوص شاشة العربيات من السطر الحقيقي
const line = /t\.own_check = ([^\n]*)/.exec(COMPUTE);
ok('لقيت سطر فحص العربية في compute.js', !!line);
const labels = line ? [...line[1].matchAll(/'([^']*[\u0600-\u06FF][^']*)'/g)].map((m) => m[1]) : [];
ok('السطر فيه نصوص عربية ظاهرة', labels.length >= 4, labels.length);
for (const s of labels) ok('نص ظاهر له ترجمة: ' + s, has(s), EN[s]);

const bodyLine = /t\.body_std = ([^\n]*)/.exec(COMPUTE);
const bodyLabels = bodyLine ? [...bodyLine[1].matchAll(/'([^']*[\u0600-\u06FF][^']*)'/g)].map((m) => m[1]) : [];
for (const s of bodyLabels) ok('نوع الجسم له ترجمة: ' + s, has(s), EN[s]);

const docLine = /t\.docs_missing = ([^\n]*)/.exec(COMPUTE);
const docLabels = docLine ? [...docLine[1].matchAll(/'([^']*[\u0600-\u06FF][^']*)'/g)].map((m) => m[1]) : [];
for (const s of docLabels) ok('الرخصة الناقصة لها ترجمة: ' + s, has(s), EN[s]);

// ٢) القديم ما اتشالش
ok('«ناقص المورد» لسه في القاموس', has('ناقص المورد'), EN['ناقص المورد']);

// ٣) الحارس بيمسك الجديد — على مقتطف مصنوع
const synthetic = "const a = 'نص جديد مالوش ترجمة'; const b = 'سليم';";
const hits = GUARD.scanText('compute.js', synthetic).map((h) => h.text);
ok('الحارس شاف النصين', hits.includes('نص جديد مالوش ترجمة') && hits.includes('سليم'), hits);
const flagged = hits.filter((t) => !has(t));
ok('الحارس بيرفع الجديد اللي بلا ترجمة', flagged.includes('نص جديد مالوش ترجمة'), flagged);
ok('الحارس مابيرفعش اللي له ترجمة', !flagged.includes('سليم'), flagged);
const inComment = GUARD.scanText('compute.js', "// شرح عربي في كومنت\nconst x = 1;").map((h) => h.text);
ok('الحارس مابيمسكش الكومنتات', inComment.length === 0, inComment);

// ٤) الفحص الحقيقي على الملفين
const r = GUARD.check();
ok('compute.js/meta.js مفيش فيهم نص جديد بلا ترجمة', r.ok && r.fresh.length === 0, r.fresh.slice(0, 5));

console.log('\nI18N-SERVER-STRINGS: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
