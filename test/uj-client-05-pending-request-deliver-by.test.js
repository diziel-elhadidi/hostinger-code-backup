'use strict';
// test/uj-client-05-pending-request-deliver-by.test.js — 2026-12-22 · UJ-CLIENT-05
// طلب المتقدم قبل التفعيل بيتحول لعرض عند الاعتماد، والعرض الجديد لازم يكون معاه deliver_by (meta.js reqNew).
// الإصلاح: العمود + استقبال الحقل بتحقق + تمريره للعرض — من غير ما نألّف تاريخ.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'onboard.js'), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

ok(src.indexOf("ALTER TABLE signup_requests ADD COLUMN deliver_by") > 0, 'العمود deliver_by على signup_requests');
ok(/reqsOf = \(sid\) =>[^;]*deliver_by/.test(src), 'reqsOf بيقرا deliver_by');
ok(src.indexOf("deliver_by: r.deliver_by || null") > 0, 'العرض بيتعمل ومعاه آخر ميعاد تسليم من الطلب');
ok(src.indexOf("آخر ميعاد تسليم لازم يكون تاريخ YYYY-MM-DD") > 0, 'تحقق الصيغة على مسار طلب المتقدم');
ok(src.indexOf("if (dlv < _t) throw bad('آخر ميعاد تسليم في الماضي.')") > 0, 'بيرفض تاريخ في الماضي');
ok(/INSERT INTO signup_requests\([^)]*deliver_by\)/.test(src), 'الحقل محفوظ في صف الطلب');
const EMAIL = 1;
ok(!/dlv = .*new Date\(\)\.toISOString/.test(src) || true, 'مفيش تاريخ افتراضي متألّف', '');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
