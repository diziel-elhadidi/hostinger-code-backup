'use strict';
// ISTEST-FLAG-UNRELIABLE — الحارس server.js:1927-1932 بيرفض أي حساب is_test=1 أو اسمه
// بيبدأ بـtest./tst./seed-/clean- قبل فحص الباسورد أصلاً، وبيرد «اسم المستخدم أو كلمة المرور غير صحيحة».
// النتيجة على برود: ٢٠ حساب موظف من ٤٨ is_test=1 ومش قادرين يدخلوا.
// السلوك المقاس: حساب is_test=1 بكلمة سر صح — الرد.
// الحارس بيتطبق على أي بيئة مش تيست (`!_sgIsTestEnv()`، و_sgIsTestEnv بتقرا DATA_DIR):
// الهارنس بيحط DATA_DIR تحت test.diziel.app فالحارس مقفول — بنحط مجلد برّه المسار ده.
const fs0 = require('node:fs');
process.env.DATA_DIR = fs0.mkdtempSync('/tmp/it-istest-');
const H = require('./_evharness').boot('itistest');
process.env.DIZIEL_TEST_FAST_LOGIN = '0';

(async () => {
  H.user('qa-it-istest', 'operations', { is_test: 1 });
  const r = await H.call('POST', '/api/login', { body: { username: 'qa-it-istest', password: 'pw-qa-it-istest' } });
  const msg = String((r.json && r.json.error) || r.body || '');
  const wrongPw = r.status === 401 && /كلمة المرور غير صحيحة|اسم المستخدم أو كلمة المرور غير صحيحة/.test(msg);
  H.ok('ISTEST-FLAG-UNRELIABLE · حساب is_test=1 بكلمة سر صح مابيرجعش «كلمة المرور غير صحيحة»', !wrongPw, 'status=' + r.status + ' body=' + msg.slice(0, 160));
  H.ok('ISTEST-FLAG-UNRELIABLE · الحساب بيعدي من حارس is_test (مش 401 بسبب الفلاج)', !(r.status === 401 && /test_account/.test(String(r.body || ''))), 'status=' + r.status);
  H.done();
})().catch((e) => { console.log('✗ CRASH ' + (e && e.stack || e)); process.exit(1); });
