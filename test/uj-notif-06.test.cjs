'use strict';
// ============================================================================
// test/uj-notif-06.test.cjs — UJ-NOTIF-06 / UJ-AR-06: عارض مستندات محمي
//   العيب: المعاينة كانت بتسند على <img src> فبتطلع فاضية للملفات اللي محتاجة هيدر،
//   والرخص والرقم القومي كانت بتفتح زي أي ملف (تنزيل/تاب) من غير حماية ولا سجل.
//   الإصلاح: 1880d7d (الملف بيتحمّل بـfetch بالهيدر، والمحكوم بيفتح على العارض المحمي بس).
//   الدليل: على 668d112f بيفشل، على 1880d7d بيعدي.
//   (فحص مصدر: سكربت متصفح — السلوك محتاج DOM.)
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const D = fs.readFileSync(path.join(__dirname, '..', 'public', 'docpreview.js'), 'utf8');

ok(/PROTECTED_WORDS/.test(D) && /رخصة/.test(D) && /الرقم القومي/.test(D), 'UJ-NOTIF-06: قايمة المستندات المحكومة (رخصة · رقم قومي · توكيل …)', null);
ok(/isProtected/.test(D), 'UJ-NOTIF-06: فيه دالة بتحدد المحكوم', null);
ok(/\/api\/doc-viewer\//.test(D), 'UJ-NOTIF-06: المحكوم بيفتح على العارض المحمي /api/doc-viewer', null);
ok(/searchParams\.get\('dl'\) === '1'\) return null/.test(D), 'UJ-NOTIF-06: زر التنزيل (?dl=1) بيفضل تنزيل مش معاينة', null);
ok(/fetch\(/.test(D) && /Authorization|headers/i.test(D), 'UJ-NOTIF-06: الملف بيتحمّل بـfetch بالهيدر الصح (مش <img src> فاضي)', null);
ok(/dz-docpv/.test(D), 'UJ-NOTIF-06: ستايل العارض (ختم/قناع) موجود', null);

// مسار العارض المحمي موجود على السيرفر (docacl) — وكل فتح بيتسجل
const ACL = fs.readFileSync(path.join(__dirname, '..', 'docacl.js'), 'utf8');
ok(/doc-viewer/.test(ACL), 'UJ-NOTIF-06: مسار العارض المحمي موجود (docacl.js)', null);
ok(/audit|log|سجل/i.test(ACL), 'UJ-NOTIF-06: فتح المستند بيتسجل', null);
ok(/no-store|Content-Disposition|inline/i.test(ACL), 'UJ-NOTIF-06: الرد بيمنع الكاش/التنزيل المباشر', null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
