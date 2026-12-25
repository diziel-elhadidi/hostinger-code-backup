'use strict';
// FEATURES-NOT-MOUNTED-ON-PROD: مسارات مركز العملات والإشعارات الدائنة متركّبة على السيرفر (مش ٤٠٤).
const N = require('./_named')('FEATURES-NOT-MOUNTED-ON-PROD');
const H = require('./_evharness').boot('mounted-named');
(async () => {
  const ck = H.sess(H.user('boss', 'admin'));
  for (const p of ['/api/credit-notes', '/api/fin/currency']) {
    const r = await H.call('GET', p, { cookie: ck });
    N.ok(r.status !== 404, 'GET ' + p + ' مش ٤٠٤', r.status + ' ' + r.body.slice(0, 120));
  }
  N.done();
})();
