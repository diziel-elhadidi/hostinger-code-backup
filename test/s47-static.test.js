'use strict';
// بند ٤٧ محور ١: ملفات النقطة والنسخ القديمة ماتتقدّمش — و.well-known والصفحات العادية زي ما هي
require('./_portal1217')(async ({ ok }) => {
  const port = require('../server').server.address().port;
  const get = async (p) => (await fetch('http://127.0.0.1:' + port + p, { redirect: 'manual', headers: { cookie: require('./_harness').withGate('') } })).status;
  for (const p of ['/.htaccess', '/download/.htaccess', '/app/client/.last_build_id', '/%2ehtaccess', '/site-preview-v1/map/staging/.backup/index-20261203-2357.html', '/site-preview-v1/game/index-backup-20261203.html']) { const s = await get(p); ok(s === 404, '404 ' + p, s); }
  for (const p of ['/.well-known/security.txt', '/', '/privacy.html', '/account-deletion.html', '/site-preview-v1/game/index.html']) { const s = await get(p); ok(s === 200, '200 ' + p, s); }
});
