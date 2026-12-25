'use strict';
// test/data-istest-portal.test.js — DATA-ISTEST-PORTAL (قسم ١ العميل)
//   العيب الأصلي: `is_test` عموده TEXT بيتخزن '1.0'، والمقارنة النصية بـ'1' بترجّع false دايمًا،
//   فصفوف التيست كانت بتتعدّ حقيقية في البوابة (والعكس).
//   الحارس: (١) مفيش أي مقارنة نصية لـis_test في portal.js · (٢) الحكم على العلم بيمر على رقم
//   (`isTestFlag`) اللي بيفهم '1.0' · (٣) فلترة صفوف التيست بتمر على `K.TEST_FLAG`/`D.noTest`.
//   node test/data-istest-portal.test.js
const fs = require('node:fs'); const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const textCmp = SRC.match(/is_test\s*=\s*'1'/g) || [];
ok(textCmp.length === 0, 'DATA-ISTEST-PORTAL: مفيش مقارنة نصية is_test=\'1\' في البوابة', JSON.stringify(textCmp));

const intCmp = SRC.match(/is_test\s*=\s*1(?![\d.])/g) || [];
ok(intCmp.length === 0, 'DATA-ISTEST-PORTAL: مفيش مقارنة is_test=1 خام (العمود TEXT بيتخزن 1.0)', JSON.stringify(intCmp));

ok(/const isTestFlag = \(v\) => Number\(v\) === 1;/.test(SRC), 'DATA-ISTEST-PORTAL: الحكم على العلم بيمر على رقم (يفهم 1.0)', 'مش موجود');
ok(/is_test عموده TEXT/.test(SRC), 'DATA-ISTEST-PORTAL: العيب موثّق في الكود نفسه (سبب الحارس)', 'مش موثّق');

// الحكم نفسه: نسحب الدالة من المصدر ونجربها على القيم اللي بتيجي من القاعدة فعلاً
const i = SRC.indexOf('const isTestFlag = (v) =>');
const j = SRC.indexOf('\n', i);
const fn = new Function(SRC.slice(i, j) + '\nreturn isTestFlag;')();
ok(fn('1.0') === true && fn('1') === true && fn(1) === true, 'DATA-ISTEST-PORTAL: 1.0 / 1 / 1 كلها «تجريبي»', JSON.stringify([fn('1.0'), fn('1'), fn(1)]));
ok(fn('0.0') === false && fn(0) === false && fn('') === false && fn(null) === false, 'DATA-ISTEST-PORTAL: 0.0 / 0 / فاضي / null كلها «حقيقي»', JSON.stringify([fn('0.0'), fn(0), fn(''), fn(null)]));

ok(/const ownTestOk = \(code\) => \(D\.isTestEnv\(\) \|\| partyIsTest\(code\)\)/.test(SRC), 'DATA-ISTEST-PORTAL: صفوف التيست بتظهر لصاحبها بس (ownTestOk)', 'مش موجود');
const noTestUse = (SRC.match(/D\.noTest\(/g) || []).length;
ok(noTestUse >= 8, 'DATA-ISTEST-PORTAL: الفلترة مطبقة على استعلامات البوابة (D.noTest)', String(noTestUse));

console.log('\ndata-istest-portal: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
