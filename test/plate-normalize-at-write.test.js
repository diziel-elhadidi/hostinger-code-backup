'use strict';
// test/plate-normalize-at-write.test.js — PLATE-NORMALIZE-AT-WRITE
// نفس اللوحة كانت بتتخزن بترتيبين («أبج123» و«أ ب ج 123») حسب المسار اللي كتبها،
// لأن التطبيع كان في العرض بس. الإصلاح: تطبيع قبل أي كتابة في db.insert/update.
const fs = require('fs');
const path = require('path');
const I = require('../identity');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ١) الشكل الموحّد
ok(I.canonPlate('أبج123') === 'أ ب ج 123', '١) أبج123 ⇒ «أ ب ج 123»', I.canonPlate('أبج123'));
ok(I.canonPlate('أ ب ج 123') === 'أ ب ج 123', '٢) المكتوبة صح فاضلة زي ما هي');
ok(I.canonPlate('123أبج') === 'أ ب ج 123', '٣) الرقم قبل الحروف برضه بيتوحد');
ok(I.canonPlate('') === null && I.canonPlate(null) === null, '٤) الفاضي null مش نص');
ok(I.canonPlate('AB-123') === 'AB-123', '٥) اللاتيني/الشرطة بتتساب بالحرف (ضياع آمن)');

// ٢) التطبيع متوصل بالكتابة
const src = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
ok(/function _normPlateIn\(e, obj\)/.test(src), '٦) فيه مكان واحد للتطبيع');
const i1 = src.indexOf('function insert('), ins = src.slice(i1, i1 + 1000);
ok(/_normPlateIn\(e, obj\)/.test(ins), '٧) insert بيطبّع اللوحة قبل الكتابة');
const i2 = src.indexOf('function update('), upd = src.slice(i2, i2 + 1600);
ok(/_normPlateIn\(e, patch\)/.test(upd), '٨) update بيطبّع اللوحة قبل الكتابة');
ok(/'head_plate'/.test(src) && /e === 'trailers' \? \['plate'\]/.test(src), '٩) الحقول: trucks.head_plate و trailers.plate');

if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 9/9');
process.exit(0);
