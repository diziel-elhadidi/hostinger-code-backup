'use strict';
// UJ-MAINT-01: /api/truck-maint لازم يرد — كان بيرمي 500 (res is not defined).
const N = require('./_named')('UJ-MAINT-01');
const H = require('./_evharness').boot('named-maint');
(async () => {
  const ck = H.sess(H.user('mboss', 'admin'));
  for (const url of ['/api/truck-maint', '/api/truck-maint/TR-1']) {
    const r = await H.call('GET', url, { cookie: ck });
    N.ok(r.status === 200, 'GET ' + url + ' = 200', r.status + ' ' + r.body.slice(0, 160));
  }
  N.done();
})();
