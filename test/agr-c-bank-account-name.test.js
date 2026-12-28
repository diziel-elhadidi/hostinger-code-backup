'use strict';
// AGR-C-BANK-ACCOUNT-NAME — قرار محمد ٢٦/١٢ ٧:٢٣ م: اسم صاحب الحساب البنكي في عقد العميل AGR-C
// لازم يكون الاسم الرسمي «شركة الشبكة العنكبوتية للنقل البري»، مش اسم شخص.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const COMPANY = 'الشبكة العنكبوتية للنقل البري';
const OLD_PERSON = 'محمد اسماعيل محمود اسماعيل';
let ok = 0, bad = 0;
const t = (name, cond, note) => { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name + (note ? ' :: ' + note : '')); } };
let txt = '';
try { txt = fs.readFileSync(path.join(ROOT, 'docs/contracts/AGR-C-v4.md'), 'utf8'); } catch (e) { }
t('AGR-C-BANK-ACCOUNT-NAME · قالب عقد العميل موجود', !!txt, 'docs/contracts/AGR-C-v4.md مش موجود');
const bankLine = txt.split('\n').find((l) => /IBAN|بنك مصر|تحويل بنكي/.test(l)) || '';
t('AGR-C-BANK-ACCOUNT-NAME · بيانات الحساب البنكي موجودة في العقد', !!bankLine, 'مفيش سطر حساب بنكي');
t('AGR-C-BANK-ACCOUNT-NAME · صاحب الحساب اسمه «' + COMPANY + '»', bankLine.includes(COMPANY), bankLine ? bankLine.slice(0, 160) : 'مفيش سطر');
t('AGR-C-BANK-ACCOUNT-NAME · العقد مابيطبعش اسم شخص كصاحب حساب', !/باسم\s+محمد/.test(bankLine) && !bankLine.includes(OLD_PERSON), bankLine ? bankLine.slice(0, 160) : 'مفيش سطر');
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
