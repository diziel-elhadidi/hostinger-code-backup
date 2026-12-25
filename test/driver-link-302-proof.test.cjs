'use strict';
// test/driver-link-302-proof.test.cjs — DRIVER-LINK-GOES-TO-DOWNLOAD
// البند: لينك السواق /driver/ كان بيودّي على صفحة التحميل بدل الشاشة الشغالة.
// الإثبات: طلب حقيقي على نفس http.Server — لازم 302 على '/' لأي مسار تحت /driver/،
// وصفحة /download تفضل شغالة (الميزة ماتشالتش).
// قاعدة: يفشل على أب الكوميت 8637eaa7e… وينجح عليه.
const H = require('./_ujops');
H.boot('drv302');
const { server } = require('../server');
const { Readable } = require('node:stream');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };

function call(method, url) {
  return new Promise((resolve) => {
    const req = Readable.from([Buffer.alloc(0)]);
    req.method = method; req.url = url;
    req.headers = { host: '127.0.0.1', accept: 'text/html' };
    req.socket = { remoteAddress: '127.0.0.1' };
    const chunks = []; let status = 0, loc = null, ctype = '';
    const res = {
      statusCode: 200,
      setHeader: (k, v) => { if (String(k).toLowerCase() === 'location') loc = v; if (String(k).toLowerCase() === 'content-type') ctype = v; },
      getHeader: () => undefined, removeHeader: () => {},
      writeHead: (s, h) => { status = s; if (h) for (const k of Object.keys(h)) { if (k.toLowerCase() === 'location') loc = h[k]; if (k.toLowerCase() === 'content-type') ctype = h[k]; } },
      write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
      end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, loc, ctype, body: Buffer.concat(chunks).toString('utf8') }); },
      on: () => {}, once: () => {}, emit: () => {},
    };
    try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, loc: null, ctype: '', body: 'THROW ' + e.message }); }
  });
}

(async () => {
  const a = await call('GET', '/driver/');
  ok(a.status === 302, '/driver/ بيرد تحويل', 'status=' + a.status);
  ok(a.loc === '/', '/driver/ بيودّي على الشاشة الشغالة', 'loc=' + a.loc);
  const b = await call('GET', '/driver/#/home');
  ok(b.status === 302 && b.loc === '/', 'لينك الإشعارات تحت /driver/ بيوصل لنفس الشاشة', 'status=' + b.status + ' loc=' + b.loc);
  const c = await call('GET', '/driver/anything/deep');
  ok(c.status === 302 && c.loc === '/', 'أي مسار تحت /driver/ بيعمل نفس التحويل', 'status=' + c.status + ' loc=' + c.loc);
  const d = await call('GET', '/download');
  ok(d.status === 200, '/download لسه شغالة', 'status=' + d.status);
  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
