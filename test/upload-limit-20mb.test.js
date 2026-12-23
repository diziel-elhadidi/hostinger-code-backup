'use strict';
// test/upload-limit-20mb.test.js — UI-152
//
// العيب: الواجهة بتسمح بملف لحد ٢٠ ميجا (public/app.js: `f.size > 20 * 1024 * 1024`)،
// والملف بيتحول base64 جوه JSON (fileToUpload → readFileAsDataURL) فالجسم ~١٫٣٣ حجمه،
// والسيرفر كان بيقرا الرفع بـreadBody(req, 12e6) = ١٢ ميجا:
//   • أي ملف أكبر من ~٩ ميجا بيترفض على السيرفر رغم إن الواجهة قبلته.
//   • وreadBody كان بيدمّر الاتصال عند limit + 8e6 قبل ما المتصفح يقرا الـ413 ⇒ «فشل الشبكة»
//     بدل رسالة مفهومة.
//
// الحارس ده بيختبر: الحد الواحد، إنه بيسع ملف ٢٠ ميجا بعد الـbase64، إن الرسالة فيها الرقم،
// وإن مسارات الرفع بقت بتستخدمه بدل 12e6.
const fs = require('node:fs');
const path = require('node:path');

let ok = 0, bad = 0;
const t = (cond, label, extra) => { if (cond) { ok++; console.log('✓ ' + label); } else { bad++; console.log('✗ ' + label + (extra ? ' :: ' + extra : '')); } };

const UL = require('../uploadlimits');
const UI_MAX = 20 * 1024 * 1024;

// ١) الحد موحّد مع الواجهة
t(UL.FILE_MAX === UI_MAX, 'حد الملف = ٢٠ ميجا (نفس رقم الواجهة)', String(UL.FILE_MAX));

// ٢) جسم الطلب بيسع ملف ٢٠ ميجا بعد base64 — ده اللي كان بيفشل
const need = Math.ceil(UI_MAX * 4 / 3);
t(UL.BODY_MAX >= need, 'جسم الطلب بيسع ملف ٢٠ ميجا بعد base64', 'محتاج ' + need + ' · الحد ' + UL.BODY_MAX);
t(UL.BODY_MAX > 12e6, 'الحد أكبر من 12e6 القديم', String(UL.BODY_MAX));

// ٣) الرسالة فيها رقم مفهوم، مش «حجم الملف كبير»
const msg = UL.message(UL.BODY_MAX);
t(/\d/.test(msg) && /ميجا/.test(msg), 'رسالة الرفض بتقول الحد بالرقم', msg);
t(!/^حجم الملف كبير$/.test(msg), 'الرسالة مش «الملف كبير» المجردة', msg);

// ٤) مسارات الرفع بقت بتستخدم الحد الموحّد مش 12e6
const drv = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
const uses = (drv.match(/readBody\(req, require\('\.\/uploadlimits'\)\.BODY_MAX\)/g) || []).length;
t(uses >= 3, 'مسارات رفع السواق (pod · load-photo · profile-docs) بتستخدم الحد الموحّد', 'الموجود ' + uses);
t(!/readBody\(req, 12e6\)/.test(drv), 'مفيش مسار رفع في driver.js لسه على 12e6');

// ٤ب) مسارات مستندات المستخدم (docs.js) — المتقدّم/العميل والدريفر
const docs = fs.readFileSync(path.join(__dirname, '..', 'docs.js'), 'utf8');
const docsUses = (docs.match(/readBody\(req, require\('\.\/uploadlimits'\)\.BODY_MAX\)/g) || []).length;
t(docsUses >= 2, 'docs.js: رفع الدريفر + رفع الطرف على الحد الموحّد', 'الموجود ' + docsUses);
t(!/readBody\(req, (12|9)e6\)/.test(docs), 'مفيش مسار مستندات لسه على 12e6 أو 9e6');

// ٥) readBody بيدي فرصة للرد يوصل قبل قطع الاتصال
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
t(/if \(n > limit \* 2\) req\.destroy\(\)/.test(srv), 'قطع الاتصال عند ضعف الحد — مش +8 ميجا فوقه (عشان الـ413 يوصل)');
t(/require\('\.\/uploadlimits'\)\.message\(limit\)/.test(srv), 'رسالة 413 بتجي من الحد الموحّد');

console.log((bad ? 'FAILED' : 'OK') + ' — ' + ok + ' ناجح · ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
