'use strict';
// INVOICE-ADMIN-RATE-PER-TRIP — سطر «رسوم إدارية» في الفاتورة بيطبع **نسبة النقلة** لو ليها نسبة خاصة،
// وإلا الافتراضي من pricelayer.
//   قبل: `invoices.js` كان بياخد `pricelayer.adminPct()` دايمًا — يعني نسبة الحالة الافتراضية (٣٪)
//   حتى لو النقلة ليها نسبة إداري معدّلة (أمر-٢٧٦: النسب بتتعدل لكل نقلة)، فالفاتورة تطبع رقم غلط.
//   بعد: `adminRateFor(opCode)` بيقرا `tripsplit.resolve(opCode)`؛ نسبة النقلة لو `source==='trip'`،
//   وإلا الافتراضي. فشل القراءة بيتسجّل ومبيرميش — الفاتورة مش بتقف على نسبة.
//   node test/invoice-admin-rate-per-trip.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('invadmin-');
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

// تزييف tripsplit/pricelayer عشان نتحكم في المدخلات
const tsPath = require.resolve('../tripsplit'), plPath = require.resolve('../pricelayer');
const realTs = require.cache[tsPath], realPl = require.cache[plPath];
let tsMode = { source: 'settings', pct: { admin_fee_pct: 0.03 } };
let tsThrows = false;
require.cache[tsPath] = { id: tsPath, filename: tsPath, loaded: true, exports: {
  resolve: () => { if (tsThrows) throw new Error('tripsplit down'); return tsMode; },
  LABELS: { diesel_residual: undefined },
} };
require.cache[plPath] = { id: plPath, filename: plPath, loaded: true, exports: Object.assign({}, realPl ? realPl.exports : {}, { adminPct: () => 0.03 }) };

const INV = require('../invoices');
ok('invoices.js بيصدّر adminRateFor', typeof INV.adminRateFor === 'function');

// ١) نقلة بنسبة خاصة معدّلة → النسبة المعدّلة
tsMode = { source: 'trip', pct: { admin_fee_pct: 0.10 } };
ok('نسبة النقلة المعدّلة (١٠٪) هي اللي بتتقرا', INV.adminRateFor('OP-X') === 0.10, String(INV.adminRateFor('OP-X')));

// ٢) نقلة من غير نسبة خاصة → الافتراضي
tsMode = { source: 'settings', pct: { admin_fee_pct: 0.03 } };
ok('نقلة من غير نسبة خاصة → الافتراضي ٣٪', INV.adminRateFor('OP-Y') === 0.03, String(INV.adminRateFor('OP-Y')));

// ٣) نسبة النقلة صفر → صفر (مفيش سطر إداري)
tsMode = { source: 'trip', pct: { admin_fee_pct: 0 } };
ok('نسبة النقلة صفر → صفر (مفيش سطر)', INV.adminRateFor('OP-Z') === 0, String(INV.adminRateFor('OP-Z')));

// ٤) فشل القراءة → الافتراضي، ومفيش رمي
tsThrows = true;
let threw = null, v = null;
try { v = INV.adminRateFor('OP-E'); } catch (e) { threw = e; }
ok('فشل قراءة نسبة النقلة: مفيش رمي', threw === null, threw && threw.message);
ok('فشل قراءة نسبة النقلة: بيرجع الافتراضي', v === 0.03, String(v));
tsThrows = false;

// ٥) النسبة الداخلية بتيجي من الدالة (مش adminPct مباشرة)
// قرار محمد 282487057 — الرسوم الإدارية داخل سطر النقل، مفيش سطر مستقل
const src = fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8');
ok('النسبة الداخلية بتتقري من adminRateFor', /const afp = adminRateFor\(/.test(src));
ok('مفيش استدعاء قديم adminPct() لسطر الرسوم', !/adminPct\(\)\);/.test(src));
ok('مفيش سطر «رسوم إدارية» على الفاتورة (الإداري بيتلمّ في سطر النقل)', !/description: 'رسوم إدارية/.test(src));

if (realTs) require.cache[tsPath] = realTs; else delete require.cache[tsPath];
if (realPl) require.cache[plPath] = realPl;
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
