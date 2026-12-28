'use strict';
// HAZARDOUS-FLAG-PERSISTED (قرار محمد ٢٧ ديسمبر — رسالة 272851263)
// السلوك المتوقع: العميل يعلن الخطورة من بوابته، والتصريح بيتحفظ على الطلب.
// البوابة بتستدعي hazmat.assertAllowed على أي إعلان خطورة (portal.js:1621 مسار التعديل · portal.js:2161 مسار الإنشاء).
const HZ = require('../hazmat');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
let err = null;
try { HZ.assertAllowed(true); } catch (e) { err = e; }
ok(!err, 'إعلان الخطورة من العميل بيعدّي (مش مرفوض بقاعدة hazmat)', err && err.message);
let err2 = null;
try { HZ.assertAllowed('نعم'); } catch (e) { err2 = e; }
ok(!err2, 'نفس الحكم على «نعم»', err2 && err2.message);
const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'portal.js'), 'utf8');
ok(/request_hazardous_declared/.test(src), 'مسار التسجيل في التدقيق موجود (request_hazardous_declared)');
ok(/UPDATE offers SET hazardous=\?/.test(src), 'كتابة hazardous على الطلب موجودة');
console.log((fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
