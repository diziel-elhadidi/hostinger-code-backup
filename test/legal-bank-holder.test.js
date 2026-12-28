'use strict';
// BANK-HOLDER-COMPANY (قرار محمد ٢٨ ديسمبر ٢٠٢٦): الحساب البنكي باسم الشركة، مش باسم شخص.
// الحارس ده بيمنع رجوع الاسم الشخصي لأي مستند بيقول للعميل يحوّل فين، ويثبت إن الاسم المستخدم
// هو اسم الشركة، وإن الـIBAN اللي في القالب هو نفسه اللي في الإعدادات (من غير ما نغيّر رقم).
//   node test/legal-bank-holder.test.js
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

const PERSONAL = ['محمد اسماعيل محمود', 'محمد إسماعيل محمود', 'Mohamed Ismail Mahmoud'];
const COMPANY = 'شركة الشبكة العنكبوتية للنقل البري';

// ١) الاسم الشخصي مش في أي ملف قانوني أو مطبوع أو إعداد
const FILES = [
  'docs/contracts/AGR-C-v4.md', 'docs/contracts/AGR-S-v3.md', 'docs/contracts/AGR-P-v1.md',
  'templates/legal/terms.html', 'templates/legal/privacy.html', 'templates/legal/account-deletion.html',
  'meta.js', 'bol.js', 'invoices.js', 'legaltpl.js', 'docsen.js',
];
for (const f of FILES) {
  let src = '';
  try { src = R(f); } catch (e) { ok(f + ': الملف موجود', false, e.message); continue; }
  const hit = PERSONAL.filter((p) => src.indexOf(p) >= 0);
  ok(f + ': مفيش اسم حساب شخصي', hit.length === 0, hit.join(' · '));
}

// ٢) بند السداد في عقد العميل: باسم الشركة، والـIBAN زي ما هو
const agr = R('docs/contracts/AGR-C-v4.md');
ok('AGR-C-v4: بند السداد باسم الشركة', agr.indexOf('باسم ' + COMPANY) > 0);
ok('AGR-C-v4: مفيش «باسم محمد»', !/باسم\s+محمد/.test(agr));
const ibanInDoc = (agr.match(/EG\d{10,}/) || [''])[0];
ok('AGR-C-v4: الـIBAN مكتوب في العقد', !!ibanInDoc, ibanInDoc);

// ٣) الإعدادات: صاحب الحساب = اسم الشركة، والـIBAN هو نفسه اللي في العقد
const meta = R('meta.js');
const mHolder = /company_bank_holder:\s*'([^']*)'/.exec(meta);
const mIban = /company_bank_iban:\s*'([^']*)'/.exec(meta);
const mBank = /company_bank_name:\s*'([^']*)'/.exec(meta);
ok('meta.js: صاحب الحساب اسم الشركة', !!mHolder && mHolder[1].trim() === COMPANY, mHolder && mHolder[1]);
ok('meta.js: الـIBAN مطابق للي في العقد', !!mIban && !!ibanInDoc && mIban[1].trim() === ibanInDoc, (mIban && mIban[1]) + ' vs ' + ibanInDoc);
ok('meta.js: اسم البنك موجود كإعداد', !!mBank && !!mBank[1].trim(), mBank && mBank[1]);

// ٤) القالب بيحوّل بيانات السداد لمتغيرات (مش نص مدفون)
const tpl = require('../legaltpl');
const body = tpl.toTemplate('AGR-C-v4', agr);
ok('القالب: الـIBAN بقى {{bank_iban}}', body.indexOf('{{bank_iban}}') > 0 && body.indexOf(ibanInDoc) < 0);
ok('القالب: صاحب الحساب بقى {{bank_holder}}', body.indexOf('{{bank_holder}}') > 0);
ok('القالب: اسم البنك بقى {{bank_name}}', body.indexOf('{{bank_name}}') > 0);
const v = tpl.settingsVars();
ok('الرندر: صاحب الحساب من الإعدادات = اسم الشركة', v.bank_holder === COMPANY, v.bank_holder);

// ٥) بوليصة الشحن المطبوعة: بند السداد باسم الشركة
const bol = R('bol.js');
ok('bol.js: بند السداد بيقول «التحصيل باسم شركة الشبكة العنكبوتية للنقل البري»', bol.indexOf('التحصيل باسم ' + COMPANY) > 0);

console.log('\nbank-holder: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
