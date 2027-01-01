'use strict';
/* حارس مصدر لبند 495 — اعتماد مستندات سواق ناقل.
   node test/driver-docs-review-495.test.cjs
   بيقرا driver.js من الشجرة ويتأكد إن:
   ١) الأنواع اللي السواق بيرفعها = اللي شاشة المراجعة بتعتمدها (مفيش نوع بيرفع ومستحيل يتعتمد).
   ٢) مسار المراجعة بيرفض أي نوع مش في القايمة (404 المستند غير موجود).
   ٣) الاعتماد بيكتب review + review_by + review_at ويسجل تدقيق driver_docs_review.
   ٤) رد شاشة المراجعة بيرجّع alert_days (اللي التطبيق بيبني عليه تنبيه الانتهاء — بند 196). */
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');

const line = (re) => (src.match(re) || [])[0] || '';

// ١) القايمتين
const docKinds = line(/const DOC_KINDS = \[[^\]]*\];/);
const reviewKinds = line(/const REVIEW_DOCS = \[[^\]]*\];/);
ok(!!docKinds, 'DOC_KINDS موجودة');
ok(!!reviewKinds, 'REVIEW_DOCS موجودة');
for (const k of ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين']) {
  ok(docKinds.includes(k), `DOC_KINDS فيها «${k}» (السواق يقدر يرفعها)`);
  ok(reviewKinds.includes(k), `REVIEW_DOCS فيها «${k}» (الموظف يقدر يعتمدها)`);
}
ok(reviewKinds.includes('...OPT_DOCS'), 'REVIEW_DOCS بتضم المستندات الاختيارية كمان');

// ٢) مسار المراجعة بيرفض الأنواع الغريبة
ok(/REVIEW_DOCS\.includes\(a\.kind\)/.test(src), 'مسار expiry/review بيتحقق من REVIEW_DOCS.includes(a.kind)');
const reviewBlock = src.slice(src.indexOf("p[3] === 'review'"), src.indexOf("p[3] === 'review'") + 1400);
ok(/b\.status === 'ok' \? 'معتمد'/.test(reviewBlock), 'status=ok بيتحول «معتمد»');
ok(/b\.status === 'no' \? 'مرفوض'/.test(reviewBlock), 'status=no بيتحول «مرفوض»');
ok(/review=\?, review_by=\?, review_at=\?/.test(reviewBlock), 'الاعتماد بيكتب review + review_by + review_at');
ok(/driver_docs_review/.test(reviewBlock), 'الاعتماد بيتسجل في سجل التدقيق (driver_docs_review)');

// ٣) alert_days في رد شاشة المراجعة
ok(/alert_days:\s*ad/.test(src), 'رد شاشة المراجعة بيرجّع alert_days');

// ٤) السواق بيشوف حالة مستنداته هو (مش بس الموظف)
ok(/profile-docs/.test(src), 'مسار driver/profile-docs موجود للسواق');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
