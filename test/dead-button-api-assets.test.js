'use strict';
// DEAD-BUTTON-API-ASSETS (٣١ ديسمبر ٢٠٢٦): شاشة الأصول في الواجهة بتنادي /api/assets،
// وassets.js فيه الراوتات جاهزة وregister() موجودة، ومحدش بيناديها ⇒ 404 لزرار شغال.
const H = require('./_evharness').boot('api-assets');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' — ' + JSON.stringify(x) : '')); } };
(async () => {
  const adm = H.sess(H.user('u-assets-admin', 'admin', {}));
  const r = await H.call('GET', '/api/assets', { cookie: adm });
  ok(r.status !== 404, 'الراوت مسجّل (مش 404)', r.status + ' ' + String(r.body).slice(0, 120));
  ok(r.status === 200, 'GET /api/assets بيرجّع ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const cl = H.sess(H.user('u-assets-client', 'client', {}));
  const r2 = await H.call('GET', '/api/assets', { cookie: cl });
  ok(r2.status === 403 || r2.status === 401, 'غير المالي بيتنع (٤٠٣/٤٠١) مش 404', r2.status);
  console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})();
