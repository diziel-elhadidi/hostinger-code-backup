'use strict';
// test/data-istest-type.test.js — DATA-ISTEST-TYPE
const fs = require('fs');
const path = require('path');
const D = require('../db');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
ok(D.isTestVal('1.0') === true, '١) القراءة المتسامحة: 1.0 = تيست');
ok(D.isTestVal('1') === true && D.isTestVal(1) === true && D.isTestVal(true) === true, '٢) 1 وtrue كمان');
ok(D.isTestVal('0') === false && D.isTestVal(0) === false && D.isTestVal(null) === false, '٣) الصفر والفاضي مش تيست');
ok(typeof D.normTestFlag === 'function', '٤) normTestFlag موجودة');
ok(D.normTestFlag('1.0') === 1 && D.normTestFlag('1') === 1 && D.normTestFlag(true) === 1 && D.normTestFlag(1) === 1, '٥) كل أشكال التيست بتتطبع لـ1');
ok(D.normTestFlag('0') === 0 && D.normTestFlag(0) === 0 && D.normTestFlag(null) === 0, '٦) كل أشكال مش-تيست بتتطبع لـ0');
const src = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
ok(/function _normTestIn\(obj\)/.test(src), '٧) فيه مكان واحد للتطبيع');
const i1 = src.indexOf('function insert('), ins = src.slice(i1, i1 + 900);
ok(/_normTestIn\(obj\)/.test(ins), '٨) insert بيطبّع قبل الكتابة');
const i2 = src.indexOf('function update('), upd = src.slice(i2, i2 + 4000);   // النافذة ١٤٠٠ كانت بتقيس مسافة مش سلوك: بلوك بوابة finclose اتضاف جوه update بعد التيست، فالتطبيع بقى على +١٧٤٢ حرف
ok(/_normTestIn\(patch\)/.test(upd), '٩) update بيطبّع قبل الكتابة');
ok(/is_test: normTestFlag\(obj\.is_test\)/.test(src), '١٠) التطبيع بيكتب 1/0 بس');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 10/10');
process.exit(0);
