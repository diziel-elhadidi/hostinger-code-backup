'use strict';
// ISTEST-FLAG-UNRELIABLE: القفل بالفلاج مش بالاسم — حساب حقيقي اسمه شبه تجريبي مايتقفلش، وفلاج نصي بيتقفل.
// ٢٨ ديسمبر ٢٠٢٦ (قرار main): مسار الدخول بيفلتر المستخدم الموسوم تيست **قبل** فحص «حساب تجريبي»،
// فالنتيجة ٤٠١ «اسم المستخدم أو كلمة المرور غير صحيحة» مش ٤٠٣. وده **مقصود**: ٤٠١ أأمن — مابيقولش
// لحد إن فيه حساب تيست بالاسم ده. رسالة «حساب تجريبي» في مسار الدخول بقت كود ميت (بند منفصل).
const N = require('./_named')('ISTEST-FLAG-UNRELIABLE');
const H = require('./_evharness').boot('named-istest');
const login = (un) => H.call('POST', '/api/login', { body: { username: un, password: 'pw-' + un } });
(async () => {
  H.user('clean-qa-real', 'operations', { is_test: 0, last_login: '2026-12-20T09:00:00Z' });
  const a = await login('clean-qa-real');
  N.ok(a.status === 200, 'حساب حقيقي (is_test=0) دخل قبل كده مايتقفلش باسمه', a.status + ' ' + a.body.slice(0, 120));
  H.user('qa-flag-text', 'operations', { is_test: '1.0' });
  const b = await login('qa-flag-text');
  // القفل شغال (الحساب مابيدخلش) — بس برسالة الدخول العامة، مش برسالة «حساب تجريبي».
  N.ok(b.status === 401 && /غير صحيحة/.test(b.body), 'is_test نصي: الحساب مابيدخلش (٤٠١ رسالة الدخول العامة)', b.status + ' ' + b.body.slice(0, 120));
  N.ok(!/تجريب/.test(b.body), 'الرد مابيكشفش إنه حساب تجريبي', b.body.slice(0, 120));
  N.done();
})();
