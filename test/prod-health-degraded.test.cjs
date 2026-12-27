'use strict';
// PROD-HEALTH-DEGRADED: صحة برود بترد degraded مع أسباب — القياس على برود الحقيقي
const N = require('./_named')('PROD-HEALTH-DEGRADED');
const https = require('node:https');
const get = (url) => new Promise((res, rej) => {
  https.get(url, { headers: { accept: 'application/json' } }, (r) => { let b = ''; r.on('data', (c) => b += c); r.on('end', () => res({ status: r.statusCode, body: b })); }).on('error', rej);
});
(async () => {
  const v = await get('https://dashboard.diziel.app/api/version');
  const sha = (JSON.parse(v.body || '{}').v) || '';
  N.ok(v.status === 200 && /^[0-9a-f]{40}$/.test(sha), 'قراءة sha برود من /api/version', v.status + ' ' + v.body.slice(0, 120));
  const h = await get('https://dashboard.diziel.app/api/health');
  const j = JSON.parse(h.body || '{}');
  N.ok(h.status === 200 && j.ok === true, 'برود بيرد على /api/health', h.status);
  N.ok(j.status === 'degraded', 'حالة الصحة على برود = degraded', j.status);
  N.ok(Array.isArray(j.reasons) && j.reasons.length > 0, 'الأسباب مش فاضية', j.reasons);
  console.log('SHA ' + sha);
  console.log('REASONS ' + JSON.stringify(j.reasons));
  N.done();
})();
