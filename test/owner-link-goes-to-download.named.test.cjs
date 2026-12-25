'use strict';
// OWNER-LINK-GOES-TO-DOWNLOAD: لينك المالك /supplier/ و/owner/ و/partner/ مايوصلش لصفحة التحميل ولا 404.
const N = require('./_named')('OWNER-LINK-GOES-TO-DOWNLOAD');
const H = require('./_evharness').boot('named-ownerlink');
(async () => {
  for (const u of ['/supplier/', '/owner/', '/partner/']) {
    const r = await H.call('GET', u);
    const loc = String(r.headers.Location || r.headers.location || '');
    N.ok((r.status === 301 || r.status === 302) && loc === '/', u + ' بيحوّل على الويب الشغال «/»', r.status + ' → ' + loc);
  }
  N.done();
})();
