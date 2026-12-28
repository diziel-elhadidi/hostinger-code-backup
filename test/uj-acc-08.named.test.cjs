'use strict';
// UJ-ACC-08 — الإقفال المالي: حساب operations ما يقدرش يقفل نقلة ماليًا من الـAPI (403).
// سلوك حقيقي: السيرفر في نفس العملية + طلب PUT. إصلاح 4982e9ca.
const N = require('./_named')('UJ-ACC-08');
const H = require('./_evharness').boot('acc08named');
(async () => {
  const cl = H.D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط', is_test: 0 }, 'test');
  const code = (x) => (typeof x === 'string' ? x : x.code);
  const offer = code(H.D.insert('offers', { client: code(cl), from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', is_test: 0 }, 'test'));
  const op = code(H.D.insert('operations', { offer, status: 'تم التسليم', start_date: '2026-12-20', is_test: 0 }, 'test'));
  const ck = H.sess(H.user('opsuser', 'operations'));
  const r = await H.call('PUT', '/api/operations/' + op, { cookie: ck, body: { status: 'مقفلة مالياً' } });
  N.ok(r.status === 403 && /للحسابات أو الإدارة/.test(r.body), 'operations بيترفض 403 «القفل المالي للحسابات أو الإدارة فقط»', r.status + ' ' + r.body.slice(0, 160));
  const after = H.db.prepare('SELECT status FROM operations WHERE code=?').get(op);
  N.ok(after.status !== 'مقفلة مالياً', 'النقلة ما اتقفلتش', after.status);
  N.done();
})();
