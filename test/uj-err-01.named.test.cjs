'use strict';
// UJ-ERR-01: حساب بوابة العميل لازم يقدر يسجّل أخطاء الواجهة (مفيش 403 على client-errors).
const N = require('./_named')('UJ-ERR-01');
const H = require('./_evharness').boot('named-err01');
(async () => {
  H.ins('parties', { code: 'CD-E1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const ck = 'c' + H.sess(H.user('named_portal', 'portal', { party: 'CD-E1' }));
  const r = await H.call('POST', '/api/client-errors', { cookie: ck, body: { message: 'خطأ تجريبي', kind: 'error' } });
  N.ok(r.status === 200, 'POST /api/client-errors من حساب البوابة → ٢٠٠', r.status + ' ' + r.body.slice(0, 160));
  N.done();
})();
