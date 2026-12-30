'use strict';
// STAFF-DASHBOARD-LINK-TO-DOWNLOAD — لينك /staff/ على برود كان بيروح /download.
// المطلوب: /staff و/staff/ يروحوا لوحة الموظفين نفسها (/app/staff/) مش صفحة التحميل.
const H = require('./_evharness').boot('stafflink');

(async () => {
  for (const p of ['/staff/', '/staff']) {
    const r = await H.call('GET', p, { headers: { accept: 'text/html' } });
    const loc = String((r.headers && (r.headers.Location || r.headers.location)) || '');
    H.ok('STAFF-DASHBOARD-LINK-TO-DOWNLOAD · ' + p + ' تحويل للوحة الموظفين', r.status === 302 && loc === '/app/staff/', 'status=' + r.status + ' location=' + loc);
    H.ok('STAFF-DASHBOARD-LINK-TO-DOWNLOAD · ' + p + ' مش بيروح /download', loc !== '/download', 'location=' + loc);
  }
  // ما اتكسرش: /staff/reports لسه بيروح صفحة التقارير
  const rr = await H.call('GET', '/staff/reports', { headers: { accept: 'text/html' } });
  H.ok('STAFF-DASHBOARD-LINK-TO-DOWNLOAD · /staff/reports لسه زي ما هو (مش تحويل للوحة)', !(rr.status === 302 && String(rr.headers && rr.headers.Location || '') === '/app/staff/'), 'status=' + rr.status);
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
