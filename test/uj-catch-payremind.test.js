'use strict';
// ============================================================================
// test/uj-catch-payremind.test.js — فشل قراءة مالية مايبقاش صفر
//
// قبل: المدفوع على البوليصة يقرأ فشل → paid = 0
//       → التذكير كان بيطلب المبلغ كامل بدل المتبقي، والعميل اللي دفع جزء يتحصّل منه تاني
// بعد:  القراءة الفاشلة بترمي MONEY_DATA_UNAVAILABLE من moneyfail.js
//       وبتتسجل في procsafe — الحساب يقف بصوت عالي بدل ما يطلع رقم غلط.
//   node test/uj-catch-payremind.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let MF = null; try { MF = require('../moneyfail'); } catch (e) { MF = null; }
ok(!!MF, 'موديول moneyfail موجود');
if (!MF) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// ---------- ١) الموديول بيرمي فعلاً ----------
let threw = null; try { MF.throwMoney('payremind.js:98', new Error('db locked')); } catch (e) { threw = e; }
ok(!!threw, 'throwMoney بترمي خطأ');
ok(threw && threw.code === 'MONEY_DATA_UNAVAILABLE', 'كود الخطأ MONEY_DATA_UNAVAILABLE');
ok(threw && threw.status === 500, 'الحالة 500 — مش صفر ومش null');
ok(threw && String(threw.message).indexOf('payremind.js:98') >= 0, 'الرسالة بتقول مكان القراءة الفاشلة');
ok(threw && String(threw.message).indexOf('db locked') >= 0, 'الرسالة بتحتفظ بسبب الفشل الأصلي');

// ---------- ٢) الموقع نفسه ----------
const SRC = fs.readFileSync(path.join(ROOT, 'payremind.js'), 'utf8');
ok(SRC.indexOf("throwMoney('payremind.js:98'") >= 0, 'payremind.js: القراءة الفاشلة بترمي moneyfail (مش قيمة افتراضية)');
ok(SRC.indexOf("    try { paid = Number(x.db.prepare(\"SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status='مدفوعة'\").get(r.bol_id).s) || 0; } catch (e) { paid = 0; }") < 0, 'payremind.js: القيمة الافتراضية الصامتة القديمة اتشالت');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
