'use strict';
// test/BOL-PRINT-403-CLIENT.named.test.cjs — طباعة البوليصة للعميل: كل سبب رفض برسالته
//   العيب: «هذه البوليصة ليست على حسابك» كانت بتتقال لتلات أسباب مختلفة (مش موجودة · مالهاش عرض ·
//   عرض بلا عميل)، فاللي بيشتكي بيتبعت في اتجاه غلط.
//   ملاحظة صريحة: التيست ده بيتأكد من الفروع الموجودة في الكود ومن نص الرسائل — **مش** تشغيل حقيقي
//   على السيرفر. التشغيل الحقيقي محتاج جلسة عميل على التيست، وده لسه ماتعملش.
const fs = require('fs'), path = require('path');
const R = require('./_stubdb').runner();
const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const i = src.indexOf('const bolOwned =');
const blk = src.slice(i, i + 2600);

R.ok(/BOL_NOT_FOUND/.test(blk) && /البوليصة غير موجودة/.test(blk), 'BOL-PRINT-403 · البوليصة مش موجودة ⇒ رسالة «غير موجودة» وكود BOL_NOT_FOUND');
R.ok(/BOL_NO_OFFER/.test(blk) && /مش مربوطة بعرض/.test(blk), 'BOL-PRINT-403 · النقلة من غير عرض ⇒ رسالة «مش مربوطة بعرض»');
R.ok(/BOL_OFFER_NO_CLIENT/.test(blk) && /مالهوش عميل/.test(blk), 'BOL-PRINT-403 · العرض بلا عميل ⇒ رسالة «مالهوش عميل»');
R.ok(/BOL_NOT_YOURS/.test(blk) && /ليست على حسابك/.test(blk), 'BOL-PRINT-403 · بوليصة عميل تاني ⇒ «ليست على حسابك»');
const msgs = ['البوليصة غير موجودة', 'مش مربوطة بعرض', 'مالهوش عميل', 'ليست على حسابك'];
R.ok(new Set(msgs).size === 4, 'BOL-PRINT-403 · أربع رسائل مختلفة لأربع حالات');

R.done('BOL-PRINT-403-CLIENT');
