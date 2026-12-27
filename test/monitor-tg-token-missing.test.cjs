'use strict';
// MONITOR-TG-TOKEN-MISSING: نقص توكن تنبيهات المراقبة لازم يبان في /api/health على برود
const N = require('./_named')('MONITOR-TG-TOKEN-MISSING');
const https = require('node:https');
const get = (url) => new Promise((res, rej) => { https.get(url, { headers: { accept: 'application/json' } }, (r) => { let b = ''; r.on('data', (c) => b += c); r.on('end', () => res({ status: r.statusCode, body: b })); }).on('error', rej); });
(async () => {
  const h = await get('https://dashboard.diziel.app/api/health');
  const j = JSON.parse(h.body || '{}');
  const reasons = Array.isArray(j.reasons) ? j.reasons : [];
  console.log('REASONS ' + JSON.stringify(reasons));
  const alertReason = reasons.filter((x) => /^alerts:/.test(String(x)));
  N.ok(h.status === 200, 'برود بيرد على /api/health', h.status);
  N.ok(alertReason.length === 1, 'في سبب واحد بحالة التنبيهات في reasons', alertReason);
  N.ok(!/alerts:ok/.test(String(alertReason[0] || '')), 'حالة التنبيهات مش ok (يعني التوكن ناقص وبيّن)', alertReason[0]);
  const chk = (j.checks && (j.checks.alerts || j.alerts)) || null;
  console.log('ALERTS_CHECK ' + JSON.stringify(chk));
  N.done();
})();
