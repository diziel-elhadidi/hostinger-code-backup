'use strict';
// PENDING-ACCOUNT-HANG: حساب بوابة «بانتظار المراجعة» بياخد رد صريح (403 ورسالة) على الدخول — مش تعليق ولا ٤٠٤ في كل شاشة.
const N = require('./_named')('PENDING-ACCOUNT-HANG');
const H = require('./_evharness').boot('named-pending');
(async () => {
  const uid = H.user('p_wait', 'portal');
  H.ins('signups', { user_id: uid, kind: 'client', name: 'x', phone: '0100', status: 'بانتظار المراجعة', created_at: new Date().toISOString() });
  const r = await H.call('POST', '/api/login', { body: { username: 'p_wait', password: 'pw-p_wait' } });
  N.ok(!r.timeout && r.status > 0, 'فيه رد (مش تعليق)', r.status);
  N.ok(r.status === 403 && /بانتظار المراجعة/.test(r.body), '403 برسالة «بانتظار المراجعة»', r.status + ' ' + r.body.slice(0, 160));
  N.done();
})();
