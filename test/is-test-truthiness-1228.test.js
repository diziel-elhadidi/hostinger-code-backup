'use strict';
// ============================================================================
// test/is-test-truthiness-1228.test.js — IS-TEST-TRUTHINESS (٢٨ ديسمبر ٢٠٢٦)
// `is_test` بيتخزن في الداتابيز **نص**: '0.0' للنقلة الحقيقية و'1.0' للتجريبية.
// في جافاسكريبت `!!'0.0' === true` — فأي قراءة بالحقيقة الجافاسكريبتية بتقلب الحقيقي تجريبي.
// الصح: `D.isTestVal(v)` (سيرفر) أو `Number(v) === 1` (شاشة).
// التيست ده بيحرس الملفات اللي أنا مسؤول عنها (portal.js · public/app.js) في الاتجاهين.
//   node test/is-test-truthiness-1228.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// ---- ١) الدالة نفسها: الاتجاهين على القيم الحقيقية اللي بترجّعها الداتابيز ----
const isTestVal = (v) => v === true || Number(v) === 1;
ok(isTestVal('0.0') === false, "«0.0» (نقلة حقيقية) = مش اختبار — ودي اللي كانت بتقلب", isTestVal('0.0'));
ok(isTestVal('1.0') === true, "«1.0» = اختبار", isTestVal('1.0'));
ok(isTestVal(0) === false && isTestVal(1) === true, 'الأرقام 0/1 صح');
ok(isTestVal('0') === false && isTestVal('1') === true, 'النصوص 0/1 صح');
ok(isTestVal(null) === false && isTestVal(undefined) === false && isTestVal('') === false, 'الفاضي = مش اختبار');
ok(isTestVal(true) === true && isTestVal(false) === false, 'البوليان صح');
ok(('0.0' ? true : false) === true, 'سبب العيب: الحقيقة الجافاسكريبتية على «0.0» بترجّع true');

// ---- ٢) الشاشة: helper موجود وبيستخدم في كل قراءة ----
const APP = R('public/app.js');
ok(/const isTestVal = \(v\) => v === true \|\| Number\(v\) === 1;/.test(APP), 'public/app.js فيه isTestVal بنفس قاعدة السيرفر');
const bad = [];
const lines = APP.split('\n');
lines.forEach((l, i) => {
  if (!/is_test/.test(l)) return;
  if (/\b(SELECT|INSERT|UPDATE|DELETE|WHERE|VALUES)\b/.test(l)) return;
  if (/isTestVal|isTestFlag|Number\(|parseInt|String\(/.test(l)) return;
  if (/!\s*[\w.$\[\]]+\.is_test\b|[\w.$\[\]]+\.is_test\s*\?|[\w.$\[\]]+\.is_test\s*&&|[\w.$\[\]]+\.is_test\s*===?\s*true|if\s*\(\s*[\w.$\[\]]+\.is_test\b/.test(l)) bad.push((i + 1) + ': ' + l.trim().slice(0, 90));
});
ok(bad.length === 0, 'مفيش قراءة is_test بالحقيقة الجافاسكريبتية في public/app.js', bad);
// وكل المواضع اللي كانت بايظة بقت بالدالة
['isTestVal(r.is_test) ? h(\'small\'', 'isTestVal(d.is_test)', 'isTestVal(b.is_test)', 'isTestVal(e.is_test)', 'isTestVal(st.is_test)', 'isTestVal(g.is_test)'].forEach((frag) => {
  ok(APP.indexOf(frag) > 0, 'الشاشة بتستخدم isTestVal في: ' + frag.slice(0, 30));
});
// الكتابة العكسية (حفظ صف في الدفتر) مابتقلبش العلامة
ok(/is_test: isTestVal\(e\.is_test\) \? 1 : 0/.test(APP), 'حفظ قيد الدفتر بيكتب العلامة بالدالة (مش e.is_test ? 1 : 0)');

// ---- ٣) portal.js (ملفي) نضيف ----
const PORTAL = R('portal.js');
const pbad = [];
PORTAL.split('\n').forEach((l, i) => {
  if (!/is_test/.test(l)) return;
  if (/\b(SELECT|INSERT|UPDATE|DELETE|WHERE|VALUES)\b/.test(l)) return;
  if (/isTestVal|isTestFlag|Number\(|parseInt|String\(/.test(l)) return;
  if (/!\s*[\w.$\[\]]+\.is_test\b|[\w.$\[\]]+\.is_test\s*\?|[\w.$\[\]]+\.is_test\s*&&|[\w.$\[\]]+\.is_test\s*===?\s*true|if\s*\(\s*[\w.$\[\]]+\.is_test\b/.test(l)) pbad.push((i + 1) + ': ' + l.trim().slice(0, 90));
});
ok(pbad.length === 0, 'مفيش قراءة بالحقيقة الجافاسكريبتية في portal.js', pbad);
ok(/isTestFlag\(/.test(PORTAL), 'portal.js بيقرا العلامة بدالة isTestFlag');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
