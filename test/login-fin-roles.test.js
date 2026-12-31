'use strict';
// login-fin-roles — التيست كان قديم — القرار الجديد (محمد 2026-12-31 عبر main):
//   «حساب المراجعة يطلب كود الدخول زيه زي أي حساب تاني» ⇒ الاستثناء اتشال كله،
//   ومعاه قايمة الأدوار المالية (_FIN_ROLES) اللي كانت بتستثني الأدوار المالية من الاستثناء.
const fs = require('fs'), path = require('path');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let p = 0, f = 0; const ok = (n, c, x) => { c ? (p++, console.log('PASS ' + n)) : (f++, console.log('FAIL ' + n + (x ? ' :: ' + x : ''))); };
ok('استثناء حساب المراجعة من كود الدخول اتشال', !/!!u\.review_account && !_FIN_ROLES\.includes\(u\.role\)/.test(srv));
ok('قايمة الأدوار المالية مابقيتش في قرار الكود', !/_FIN_ROLES\.includes/.test(srv));
ok('قرار الكود بقى من loginpolicy (إعفاء مسجّل + إيميل مضاف)', /const _skipLoginCode = LP\.skipLoginCode\(u, justAddedEmail, OTPm\.staffRole\)\.skip;/.test(srv));
console.log('login-fin: ' + p + ' pass, ' + f + ' fail');
process.exit(f ? 1 : 0);
