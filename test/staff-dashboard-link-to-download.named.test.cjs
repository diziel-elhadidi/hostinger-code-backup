'use strict';
// STAFF-DASHBOARD-LINK-TO-DOWNLOAD: /staff/ لازم يوصل لوحة الموظفين مش صفحة التحميل.
const N = require('./_named')('STAFF-DASHBOARD-LINK-TO-DOWNLOAD');
const H = require('./_evharness').boot('named-stafflink');
(async () => {
  for (const u of ['/staff/', '/staff']) {
    const r = await H.call('GET', u);
    const loc = String(r.headers.Location || r.headers.location || '');
    N.ok(loc === '/app/staff/', u + ' بيحوّل على /app/staff/', r.status + ' → ' + loc);
  }
  N.done();
})();
