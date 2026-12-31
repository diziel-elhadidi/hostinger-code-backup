'use strict';
// test/ERROR-EN-NO-GENERIC.test.js — ERROR-EN-GENERIC (٣٠/١٢/٢٠٢٦، قرار محمد)
// العيب: server.js:210 كان بيحط error_en عام «Something went wrong. Try again…» لأي رسالة
//   عربية ملهاش ترجمة (٢٧٧٢ رسالة من ٣٠٦٣) — نص إنجليزي بيكذب على المستخدم.
// الإصلاح: بلا ترجمة مطابقة ⇒ بلا error_en (عقد errtext.js نفسه)، والعميل يرجع للعربي.
// التشغيل: node test/ERROR-EN-NO-GENERIC.test.js
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + x : '')); } };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

// ١) الجملة العامة مش موجودة في السيرفر خلاص
ok(!/Something went wrong\. Try again, and contact support if it keeps happening\./.test(SRC), '١) النص الإنجليزي العام اتشال من server.js');

// ٢) الإسناد بقى مشروط بوجود ترجمة
ok(/if \(_t\) body\.error_en = _t;/.test(SRC), '٢) error_en بيتحط بس لما فيه ترجمة (_t)');

// ٣) مفيش إسناد غير مشروط لـerror_en جوه دالة send
const transLine = SRC.split('\n').find((l) => /require\('\.\/errtext'\)\.en\(body\.error\)/.test(l)) || '';
ok(/if \(_t\) body\.error_en = _t;/.test(transLine), '٣) سطر الترجمة بيسند error_en بشرط _t بس', transLine.slice(0, 60));

// ٤) سلوك errtext: رسالة مش موجودة ⇒ مفيش ترجمة (يعني مفيش error_en)
const ET = require('../errtext');
ok(!ET.en('الاسم: مطلوب'), '٤) رسالة مش موجودة في الخريطة ⇒ مفيش ترجمة (مش نص عام)');
ok(!!ET.en('الرحلة غير موجودة'), '٥) رسالة موجودة ⇒ ترجمة حقيقية', ET.en('الرحلة غير موجودة'));

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
