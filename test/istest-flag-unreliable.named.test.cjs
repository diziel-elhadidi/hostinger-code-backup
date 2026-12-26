'use strict';
// ISTEST-FLAG-UNRELIABLE: القفل بالفلاج مش بالاسم — حساب حقيقي اسمه شبه تجريبي مايتقفلش، وفلاج نصي بيتقفل
const N = require('./_named')('ISTEST-FLAG-UNRELIABLE');
const H = require('./_evharness').boot('named-istest');
const login = (un) => H.call('POST', '/api/login', { body: { username: un, password: 'pw-' + un } });
(async () => {
  H.user('clean-qa-real', 'operations', { is_test: 0, last_login: '2026-12-20T09:00:00Z' });
  const a = await login('clean-qa-real');
  N.ok(a.status === 200, 'حساب حقيقي (is_test=0) دخل قبل كده مايتقفلش باسمه', a.status + ' ' + a.body.slice(0, 120));
  H.user('qa-flag-text', 'operations', { is_test: '1.0' });
  const b = await login('qa-flag-text');
  // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد): القفل ٤٠١ بالرسالة العامة — مش ٤٠٣ برسالة «حساب تجريبي» (TESTACCOUNT-GUARD).
  N.ok(b.status === 401, 'is_test نصي بيتقفل (٤٠١ بالرسالة العامة)', b.status + ' ' + b.body.slice(0, 120));
  const ghost = await login('no-such-user-xyz-000');
  N.ok(b.status === ghost.status && String(b.body) === String(ghost.body), 'مفيش تمييز بين حساب موجود ومش موجود — نفس الرد بالحرف', b.status + ' ' + b.body.slice(0, 80) + ' | ' + ghost.status + ' ' + ghost.body.slice(0, 80));
  N.done();
})();
