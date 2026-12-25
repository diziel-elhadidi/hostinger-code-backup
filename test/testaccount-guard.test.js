'use strict';
// حارس الحسابات التجريبية: الحساب التجريبي بيترفض قبل فحص كلمة السر، والحساب العادي بيوصل للفحص.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const iGuard = src.indexOf('login_blocked_test');
const iCheck = src.indexOf("D.checkPw(String(b.password || ''), u.salt, u.hash)");
ok('الحارس موجود في مسار الدخول', iGuard > 0);
ok('الحارس قبل فحص كلمة السر', iGuard > 0 && iCheck > iGuard, 'guard@' + iGuard + ' check@' + iCheck);
ok('الرد نفس رسالة كلمة السر الغلط', /login_blocked_test[\s\S]{0,400}?اسم المستخدم أو كلمة المرور غير صحيحة/.test(src));
ok('مش login_fail', !/login_blocked_test[^\n]*login_fail/.test(src));
// ٢٥ ديسمبر ٢٠٢٦: ISTEST-FLAG-UNRELIABLE شالت Number() — كانت بتقرا '1.0' و'true' كـfalse.
// الحارس بقى بيقرا الفلاج بأنواعه (_flagTest)، فالمطلوب إنه يغطي is_test=1 مش شكل المقارنة.
ok('بيغطي is_test=1', /Number\(u\.is_test\) === 1/.test(src) || (/_flagTest/.test(src) && /is_test/.test(src)));
ok('بيغطي أسماء test./tst./seed/clean', /test\\\.\|tst\\\.\|seed\[-_\]\|clean\[-_\]/.test(src) || /test\.\|tst\.\|seed\[-_\]\|clean\[-_\]/.test(src));

// سلوك: الحارس بيوقف لما البيئة مش تيست
const block = src.slice(src.lastIndexOf('if (u && !_sgIsTestEnv()) {', iGuard), iGuard + 200);
ok('الحارس مقفول على بيئة التيست', /!_sgIsTestEnv\(\)/.test(block) || /_sgIsTestEnv/.test(src.slice(iGuard - 300, iGuard)));

console.log('\nحارس الحسابات التجريبية: ' + pass + ' نجح، ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
