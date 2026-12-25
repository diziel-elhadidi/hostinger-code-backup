'use strict';
// test/hazardous-client-only.test.js — HAZARDOUS-CLIENT-ONLY
// التطبيق بيرفض «مواد خطرة» («المواد الخطرة مش متاحة على المنصة حاليًا»)،
// لكن السيرفر كان بيقبل hazardous='نعم' من أي حد بيكلم /api/portal/requests.
const HZ = require('../hazmat');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

ok(HZ.isHazardous('نعم') === true, '١) «نعم» = مواد خطرة');
ok(HZ.isHazardous(true) === true && HZ.isHazardous(1) === true, '٢) true و1 كمان');
ok(HZ.isHazardous('لا') === false && HZ.isHazardous('') === false && HZ.isHazardous(null) === false, '٣) «لا» والفاضي مش خطرة');

let threw = null;
try { HZ.assertAllowed('نعم'); } catch (e) { threw = e; }
ok(!!threw, '٤) الطلب الخطر بيترفض');
ok(threw && threw.code === 'HAZARDOUS_NOT_AVAILABLE' && threw.status === 400, '٥) كود 400 واضح', threw && threw.code);
ok(threw && threw.message === 'المواد الخطرة مش متاحة على المنصة حاليًا.', '٦) نفس رسالة التطبيق', threw && threw.message);
ok(HZ.assertAllowed('لا') === true, '٧) الطلب العادي بيعدّي');

// ٨) المسار بيستخدم البوابة قبل التخزين
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'portal.js'), 'utf8');
const line = src.split('\n').find((l) => /hazardous !== undefined/.test(l)) || '';
ok(/require\('\.\/hazmat'\)\.assertAllowed/.test(line), '٨) بوابة portal.js بتستخدم hazmat قبل الحفظ', line.slice(0, 90));

// ٩) مسار التعديل كمان بيرفض صريح (كان بيبلّع hazardous صامت)
const guardLines = src.split('\n').filter((l) => /require\('\.\/hazmat'\)\.assertAllowed/.test(l));
ok(guardLines.length >= 2, '٩) الحارس موجود في مسارين (إنشاء + تعديل)', guardLines.length);

if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 9/9');
