'use strict';
// SEC-REVIEW-LOGIN-CODE — قرار محمد 2026-12-31 (عبر main): «حساب المراجعة يطلب كود الدخول زيه زي أي حساب تاني».
// العيب القديم: سطر _skipLoginCode في server.js كان بيعفي أي حساب عليه review_account=1
// (لو دوره مش مالي، أو لو دوره reviewer) ⇒ الحساب بيدخل بباسورد بس، من غير الكود.
// الإصلاح: الاستثناء اتشال، والقرار اتنقل لـloginpolicy.js عشان يتختبر بسلوك مش بتعبير ريغيكس.
// المطلوب من التيست: من غير كود ⇒ مرفوض · بالكود الصح ⇒ داخل.
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const LP = require('../loginpolicy');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };
const staffRole = (r) => ['admin', 'accountant', 'fin_mgr', 'acc_mgr', 'executive', 'reviewer', 'ops', 'sales', 'cs_mgr', 'ops_mgr'].includes(String(r || ''));

console.log('SEC-REVIEW-LOGIN-CODE — كود الدخول لحساب المراجعة');

// ١) حساب مراجعة بعلامة review_account: الكود مطلوب في كل الأدوار
for (const role of ['reviewer', 'admin', 'ops', 'accountant', 'portal', '']) {
  ok('review_account + دور «' + (role || 'بدون') + '» ⇒ الكود مطلوب',
    LP.skipLoginCode({ review_account: 1, role, login_code_exempt: 0 }, false, staffRole).skip === false);
}
ok('review_account بيرجّع سبب واضح', LP.skipLoginCode({ review_account: 1, role: 'reviewer' }, false, staffRole).why === 'review_account_needs_code');

// ٢) الإعفاء المسجّل على الحساب لسه شغال (مش علامة review_account)
ok('login_code_exempt=1 ⇒ إعفاء مسجّل', LP.skipLoginCode({ login_code_exempt: 1 }, false, staffRole).skip === true);
ok('login_code_exempt="0"/"false"/"" ⇒ مفيش إعفاء',
  ['0', 'false', '', null, undefined].every((v) => LP.skipLoginCode({ login_code_exempt: v }, false, staffRole).skip === false));

// ٣) إضافة إيميل في نفس الدخول لغير الموظفين لسه معفية، وللموظفين لأ
ok('justAddedEmail لغير موظف ⇒ إعفاء', LP.skipLoginCode({ role: 'portal' }, true, staffRole).skip === true);
ok('justAddedEmail لموظف ⇒ مفيش إعفاء', LP.skipLoginCode({ role: 'ops' }, true, staffRole).skip === false);

// ٤) التوصيل في مسار الدخول: الكود مطلوب والباسورد لوحده مش كفاية
ok('server.js بيستخدم loginpolicy', /LP\.skipLoginCode\(u, justAddedEmail, OTPm\.staffRole\)\.skip/.test(srv));
ok('server.js مابقاش فيه استثناء review_account للكود', !/_skipLoginCode = [^;]*review_account/.test(srv));
ok('بوابة الكود مشروطة بـ!_skipLoginCode', /if \(!_skipLoginCode && \(needsEmailCode/.test(srv));
ok('من غير كود الرد بيرجّع need_email_otp', /need_email_otp: true/.test(srv));
const _v = srv.indexOf('OTP.verify(u, b.otp');
ok('الكود بيتحقق قبل إنشاء الجلسة', _v > 0 && /OTP\.verify\(u, b\.otp/.test(srv) && _v < srv.indexOf('newSession(u.id', _v));

// ٥) مفيش استثناء تاني لكود الدخول بسبب review_account في مسار الدخول
// من قرار الكود لحد إنشاء الجلسة: مفيش أي استخدام لعلامة review_account كإعفاء
const _a = srv.indexOf('const _skipLoginCode'), _b = srv.indexOf('newSession(u.id', srv.indexOf('OTP.verify(u, b.otp'));
const loginBlock = _a >= 0 && _b > _a ? srv.slice(_a, _b) : '';
ok('من قرار الكود لحد الجلسة مفيش review_account كإعفاء', loginBlock.length > 500 && !/review_account/.test(loginBlock), loginBlock.length);

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
