'use strict';
// ============================================================================
// DATA-ISTEST-TYPE — علم التيست بيتطبّع قبل الكتابة (١/٠) في مسار الكتابة
//   العمود is_test نصي؛ قيمة boolean كانت بتتخزن '1.0' أو ترفض الربط،
//   فمقارنة isTestVal بترجع false وصفوف التيست بتتحسب بيانات حقيقية.
//   الإصلاح: 108d6ccc · الأب: 108d6ccc^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('istest-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'DATA-ISTEST-TYPE';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
const read = () => D.db.prepare("SELECT is_test FROM parties WHERE code='PT-IT9'").get() || {};
try {
  D.db.prepare("INSERT INTO parties (code,name,type,status) VALUES ('PT-IT9','طرف التيست','عميل','نشط')").run();
  D.update('parties', 'PT-IT9', { is_test: true }, 'qa');
  const r = read();
  ok('كتابة is_test=true بتتخزن ١', String(r.is_test) === '1', r.is_test);
  ok('والمقارنة بتعرفها صف تيست', D.isTestVal(r.is_test) === true, r.is_test);
  D.update('parties', 'PT-IT9', { is_test: false }, 'qa');
  const r2 = read();
  ok('كتابة is_test=false بتتخزن ٠', String(r2.is_test) === '0', r2.is_test);
  ok('والمقارنة ماتحسبهوش تيست', D.isTestVal(r2.is_test) === false, r2.is_test);
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
