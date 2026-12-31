'use strict';
// login-skip-code — التيست كان قديم — القرار الجديد (محمد 2026-12-31 عبر main):
//   «حساب المراجعة يطلب كود الدخول زيه زي أي حساب تاني».
//   التيست القديم كان بيتأكد إن review_account بيعفي من الكود — أي إنه كان بيقفل العيب نفسه.
//   بقى بيتأكد إن الإعفاء اتشال، وإن اللي فاضل هو الإعفاء المسجّل على الحساب وإضافة إيميل جديد لغير الموظفين.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const line = (src.match(/const _skipLoginCode = [^;]+;/) || [''])[0];
ok('1. حساب المراجعة مابقاش بيعفي من كود الدخول', !/u\.review_account/.test(line), line);
ok('2. الإعفاء المسجّل على الحساب لسه شغال', /LP\.isExemptFlag\(u\.login_code_exempt\)/.test(src), line);
ok('3. القرار في loginpolicy بالحساب والإيميل المضاف', /LP\.skipLoginCode\(u, justAddedEmail, OTPm\.staffRole\)\.skip/.test(line), line);
ok('4. condition uses _skipLoginCode', /if \(!_skipLoginCode &&/.test(src));
ok('5. استثناء الأدوار المالية اتشال مع الاستثناء', !/_FIN_ROLES\.includes\(u\.role\)/.test(src));
console.log('login-skip: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
