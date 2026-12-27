'use strict';
// WB-03 — مفيش رقم موبايل في الصفحات العامة اللي السيرفر بيقدّمها.
//   العيب (22db20ae): رقم 01000192313 كان منشور في ١٧٩ صفحة تسويقية.
//   الإصلاح: 742423a4 (كنس الرقم من الصفحات).
//   القياس: الصفحات بتتقرا من السيرفر نفسه (serveStatic)، مش من ملفات على القرص.
//   node test/wb-03.public-pages.test.cjs
const N = require('./_named')('WB-03');
const H = require('./_evharness').boot('wb03');

const PAGES = ['/quote.html', '/index.html', '/en/privacy.html', '/site-preview-v1/ar/ai-team/index.html', '/site-preview-v1/en/ai-team/index.html'];

(async () => {
  let served = 0;
  for (const p of PAGES) {
    const r = await H.call('GET', p, {});
    if (r.status === 200 && String(r.body || '').length > 200) served++;
    N.ok(r.status === 200 && !/01000192313/.test(String(r.body || '')), 'الصفحة ' + p + ' بتتقدم من السيرفر من غير رقم الموبايل', 'status=' + r.status + ' · len=' + String(r.body || '').length);
  }
  N.ok(served >= 4, 'الصفحات اتقدمت فعلًا من السيرفر (مش ٤٠٤)', 'served=' + served + '/' + PAGES.length);
  try { H.server.close(); } catch (e) { }
  N.done();
})();
