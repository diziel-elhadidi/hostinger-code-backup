'use strict';
// TAX-BY-PARTY-REVERTED: تقرير الضريبة لكل عميل GET /api/tax/by-party موجود للمالية.
const N = require('./_named')('TAX-BY-PARTY-REVERTED');
const H = require('./_evharness').boot('named-taxparty');
(async () => {
  const ck = H.sess(H.user('named_acc', 'accountant'));
  const r = await H.call('GET', '/api/tax/by-party', { cookie: ck });
  N.ok(r.status === 200 && r.json && !r.json.error, 'المحاسب بيقرا تقرير الضريبة لكل عميل', r.status + ' ' + r.body.slice(0, 160));
  N.done();
})();
