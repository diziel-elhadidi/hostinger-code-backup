'use strict';
// test/api-headers.test.js — ترويسات الأمان على ردود /api (٢٢ ديسمبر ٢٠٢٦):
// كل رد API لازم يبقى JSON/نص صريح مع nosniff وno-store — مفيش رد بيتفسّر HTML في المتصفح.
// التشغيل: node test/api-headers.test.js
const H = require('./_evharness').boot('apiheaders');
(async () => {
  const ck = H.sess(H.user('qa-hdr', 'operations', { email_verified: 1 }));
  const h = (r, k) => (r.headers && (r.headers[k] || r.headers[k.toLowerCase()] || r.headers[k.toUpperCase()])) || '';
  for (const [name, url, cookie] of [['200', '/api/meta', ck], ['404', '/api/لا-يوجد', ck], ['401', '/api/meta', null]]) {
    const r = await H.call('GET', url, cookie ? { cookie } : {});
    H.ok('رد ' + name + ': nosniff موجود', String(h(r, 'X-Content-Type-Options')).toLowerCase() === 'nosniff', JSON.stringify(r.headers).slice(0, 160));
    H.ok('رد ' + name + ': no-store موجود', /no-store/.test(String(h(r, 'Cache-Control'))), JSON.stringify(r.headers).slice(0, 160));
    H.ok('رد ' + name + ': نوع الرد مش HTML', !/text\/html/.test(String(h(r, 'Content-Type'))), String(h(r, 'Content-Type')));
  }
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
