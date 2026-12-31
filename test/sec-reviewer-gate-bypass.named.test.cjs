'use strict';
// SEC-REVIEWER-GATE-BYPASS: دور reviewer قراءة بس — أي مسار كتابة من الراوترات بيترفض ٤٠٣.
const N = require('./_named')('SEC-REVIEWER-GATE-BYPASS');
const H = require('./_evharness').boot('reviewer-named');
(async () => {
  const ck = H.sess(H.user('rev1', 'reviewer'));
  for (const p of ['links', 'weigh', 'agreements', 'truck-licences', 'agent-targets', 'staff']) {
    const r = await H.call('POST', '/api/' + p, { cookie: ck, body: {} });
    N.ok(r.status === 403, 'reviewer بيترفض ٤٠٣ على POST /api/' + p, r.status + ' ' + r.body.slice(0, 100));
  }
  N.done();
})();
