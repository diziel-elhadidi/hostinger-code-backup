"use strict";
// HAZARDOUS-FLAG-PERSISTED — قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282152663): «تفضل مقفولة».
// إعلان الخطورة من البوابة مرفوض بقصد، والرسالة للعميل واضحة. البند مقفول «ملغي بقرار»، مش عيب.
const HZ = require('../hazmat');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
let err = null;
try { HZ.assertAllowed(true); } catch (e) { err = e; }
ok(!!err, 'إعلان الخطورة مرفوض (قرار محمد: تفضل مقفولة)', err && err.message);
ok(err && err.status === 400, 'الرفض ٤٠٠ مش ٥٠٠', err && err.status);
ok(err && err.code === 'HAZARDOUS_NOT_AVAILABLE', 'كود الخطأ باسمه', err && err.code);
ok(err && /المواد الخطرة مش متاحة على المنصة/.test(String(err.message)), 'رسالة العميل واضحة', err && err.message);
ok(HZ.isHazardous('نعم') === true && HZ.isHazardous('لا') === false, 'قراءة القيمة صح');
console.log((fail ? 'FAIL' : 'PASS') + ' hazardous ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
