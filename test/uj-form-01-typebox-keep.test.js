'use strict';
// test/uj-form-01-typebox-keep.test.js — 2026-12-22 · UJ-FORM-01
// صندوق تفاصيل الشاحنة كان بيتبني من الأول في كل حرف من «نوع الشاحنة» (input → syncType → paintTypeBox),
// فكل اللي المستخدم كتبه في حقول التفاصيل كان بيضيع. التيست بيثبت إن الرسم بقى يحفظ القيم ويرجّعها.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = src.indexOf('const paintTypeBox = () => {');
ok(i > 0, 'paintTypeBox موجود', i);
const block = src.slice(i, i + 1400);

// 2026-12-23: التنفيذ الفعلي بيحفظ بـtfKeep() ويرجّع بـtfPut() — نفس الضمان بشكل أوضح
// (tfKeep بيقرا من الحقول الحالية، وtfPut بيعرف يكتب على input وعلى select).
const capAt = block.indexOf('const keep = tfKeep()');
const clrAt = block.indexOf('typeBox.replaceChildren()');
ok(capAt > 0, 'بيحفظ القيم قبل المسح', capAt);
ok(clrAt > 0 && capAt < clrAt, 'الحفظ قبل replaceChildren (الترتيب صح)', capAt + '/' + clrAt);
ok(/tfPut\(el, keep\[f\.k\]\)/.test(block) && /hasOwnProperty\.call\(keep, f\.k\)/.test(block), 'بيرجّع القيمة على الحقل الجديد (بس لو كانت محفوظة)');
ok(/Object\.keys\(tfIn\)/.test(block), 'بيقرا القيم من الحقول الحالية قبل إعادة البناء');

// سبب المشكلة: نوع الشاحنة بيطلق syncType في كل حرف
ok(/tt\.addEventListener\('input', syncType\)/.test(src), 'نوع الشاحنة لسه بيطلق input (السبب الأصلي)');
ok(/const syncType = \(\) => \{/.test(src) && /paintTypeBox\(\);/.test(src), 'syncType بينادي paintTypeBox');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
