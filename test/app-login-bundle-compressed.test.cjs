'use strict';
// APP-LOGIN-16S-PARTNER · APP-LOGIN-17S-CLIENT — شاشة دخول التطبيقات كانت بتاخد ١٦–١٧ ثانية صفحة بيضا.
//   السبب المقاس: بندل فلاتر (main.dart.js) كان بيتخدم **خام** وبـ`Cache-Control: no-store`، يعني
//   كل فتح للتطبيق بينزّل الملف كامل من الأول. الفحص ده بيقيس اللي المستخدم بيستقبله فعلًا على السيرفر:
//   طلب حقيقي بـAccept-Encoding: br.
//   ملاحظة: بندل الشريك مش موجود في الشجرة المحلية (بيتنشر في app-private/app) — الفحص بيقيس
//   مسار العميل (نفس هاندلر الأصول) وبيتحقق من حجم بندل الشريك على القرص.
//   node test/app-login-bundle-compressed.test.cjs
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const U = require('./_uiharness.js'); U.makeEnv('applogincmp');
require('../db'); const { server } = require('../server');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };

function fetchEnc(port, p, enc, extra) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: Object.assign({ 'accept-encoding': enc }, extra || {}) }, (rs) => {
      let n = 0, first = 0;
      rs.on('data', (c) => { if (!first) first = Date.now() - t0; n += c.length; });
      rs.on('end', () => resolve({ status: rs.statusCode, h: rs.headers, bytes: n, ms: Date.now() - t0, first }));
    });
    rq.on('error', (e) => resolve({ status: 0, h: {}, bytes: 0, ms: 0, first: 0, err: String(e.message) }));
    rq.end();
  });
}

(async () => {
  const RAW = fs.statSync(path.join(__dirname, '..', 'public', 'app', 'client', 'main.dart.js')).size;
  ok('بندل العميل موجود وحجمه كبير', RAW > 4e6, (RAW / 1048576).toFixed(1) + ' ميجا');
  const PARTNER = (() => { try { return fs.statSync(path.join(__dirname, '..', 'public', 'app', 'partner', 'main.dart.js')).size; } catch (e) { return 0; } })();
  ok('بندل الشريك على القرص (بيتنشر من app-private/app)', PARTNER > 10e6, (PARTNER / 1048576).toFixed(1) + ' ميجا');

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const br = await fetchEnc(port, '/app/client/main.dart.js', 'br');
  ok('بندل العميل بيخدم مضغوط (Content-Encoding: br)', br.status === 200 && /br/.test(String(br.h['content-encoding'] || '')), 'status=' + br.status + ' enc=' + br.h['content-encoding']);
  ok('المستخدم بيستقبل أقل من ٤٠٪ من الملف', br.bytes > 0 && br.bytes < RAW * 0.4, (br.bytes / 1048576).toFixed(2) + ' ميجا من ' + (RAW / 1048576).toFixed(1));
  ok('أول بايت بيوصل بسرعة (ضغط بث مش بعد الملف كله)', br.first > 0 && br.first < 3000, br.first + 'ms · كله ' + br.ms + 'ms');
  ok('البندل بقى قابل للكاش (مش no-store)', !/no-store/.test(String(br.h['cache-control'] || '')), br.h['cache-control']);
  ok('فيه ETag للبندل', !!br.h.etag, br.h.etag);

  const et = br.h.etag;
  if (et) {
    const again = await fetchEnc(port, '/app/client/main.dart.js', 'br', { 'if-none-match': et });
    ok('الطلب التاني بـIf-None-Match بيرد ٣٠٤ (مفيش تنزيل تاني)', again.status === 304, 'status=' + again.status);
  } else { ok('الطلب التاني بـIf-None-Match بيرد ٣٠٤ (مفيش تنزيل تاني)', false, 'مفيش ETag'); }

  const html = await fetchEnc(port, '/app/client/', 'br');
  ok('ملفات الإقلاع تفضل no-store (مفيش نسخة قديمة عالقة)', /no-store/.test(String(html.h['cache-control'] || '')), html.h['cache-control']);

  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
