'use strict';
// ============================================================================
// test/uj-catch-ocprice.test.js — فشل قراءة مالية مايبقاش صفر
//
// قبل: قراءة العقد المفتوح تفشل → ocRow = null
//       → النقلة كانت ترجع للسعر العادي وتتسعر غلط بدل ما تتسعر باتفاق العقد
// بعد:  القراءة الفاشلة بترمي MONEY_DATA_UNAVAILABLE من moneyfail.js
//       وبتتسجل في procsafe — الحساب يقف بصوت عالي بدل ما يطلع رقم غلط.
//   node test/uj-catch-ocprice.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let MF = null; try { MF = require('../moneyfail'); } catch (e) { MF = null; }
ok(!!MF, 'موديول moneyfail موجود');
if (!MF) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// ---------- ١) الموديول بيرمي فعلاً ----------
let threw = null; try { MF.throwMoney('ocprice.js:24', new Error('db locked')); } catch (e) { threw = e; }
ok(!!threw, 'throwMoney بترمي خطأ');
ok(threw && threw.code === 'MONEY_DATA_UNAVAILABLE', 'كود الخطأ MONEY_DATA_UNAVAILABLE');
ok(threw && threw.status === 500, 'الحالة 500 — مش صفر ومش null');
ok(threw && String(threw.message).indexOf('ocprice.js:24') >= 0, 'الرسالة بتقول مكان القراءة الفاشلة');
ok(threw && String(threw.message).indexOf('db locked') >= 0, 'الرسالة بتحتفظ بسبب الفشل الأصلي');

// ---------- ٢) الموقع نفسه ----------
const SRC = fs.readFileSync(path.join(ROOT, 'ocprice.js'), 'utf8');
ok(SRC.indexOf("throwMoney('ocprice.js:24'") >= 0, 'ocprice.js: القراءة الفاشلة بترمي moneyfail (مش قيمة افتراضية)');
ok(SRC.indexOf("  try { ocRow = D.db.prepare('SELECT code,status FROM open_contracts WHERE UPPER(code)=?').get(String(f.open_contract).toUpperCase()); } catch (e) { ocRow = null; }") < 0, 'ocprice.js: القيمة الافتراضية الصامتة القديمة اتشالت');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
