'use strict';
// ============================================================================
// BANK-ACCOUNT-ADD-FORM-MISSING — بند من الموانع (صف ١٦٦١)
//   العيب: POST /api/bank/accounts موجود في bank.js، وشاشة المطابقة البنكية بتقرا الحسابات
//   وبتقول «أضف حسابًا من تبويب الحسابات» — ومفيش أي فورم في الشاشة بيضيف حساب.
//   الإصلاح: فورم «إضافة الحساب» في شاشة #/bank بينادي نفس الـAPI بنفس الحقول.
//   node test/bank-account-add-form.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const API = fs.readFileSync(path.join(__dirname, '..', 'bank.js'), 'utf8');

// ١) الـAPI موجود (ده اللي الشيت قال عليه موجود)
ok(/if \(method === 'POST' && p\[1\] === 'accounts' && !p\[2\]\)/.test(API), 'BANK-FORM: POST /api/bank/accounts موجود في bank.js');

// ٢) الشاشة فيها الفورم وبيستخدم نفس الـAPI
ok(/BANK-ACCOUNT-ADD-FORM-MISSING/.test(UI), 'BANK-FORM: الفورم مضاف في شاشة المطابقة البنكية');
ok(/api\('bank\/accounts', \{ method: 'POST'/.test(UI), 'BANK-FORM: الفورم بينادي POST bank/accounts');
ok(/إضافة الحساب/.test(UI), 'BANK-FORM: فيه زرار «إضافة الحساب» ظاهر للمستخدم');

// ٣) كل الحقول اللي الـAPI بيقراها موجودة في الفورم
for (const k of ['code', 'label', 'bank', 'account_no', 'iban', 'currency', 'opening_balance']) {
  ok(new RegExp('bf\\.' + k + '\\b').test(UI), 'BANK-FORM: حقل ' + k + ' موجود في الفورم');
}

// ٤) رسالة الفشل بتظهر للمستخدم (مفيش فشل صامت)
ok(/berr\.textContent = e\.message/.test(UI), 'BANK-FORM: خطأ الـAPI بيظهر للمستخدم مش بيتبلع');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'BANK-ACCOUNT-ADD-FORM-MISSING: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
