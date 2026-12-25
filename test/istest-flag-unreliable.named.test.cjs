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
  N.ok(b.status === 403 && /تجريب/.test(b.body), 'is_test نصي بيتقفل برسالة «حساب تجريبي»', b.status + ' ' + b.body.slice(0, 120));
  N.done();
})();
