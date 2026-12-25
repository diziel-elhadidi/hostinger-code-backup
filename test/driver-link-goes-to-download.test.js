'use strict';
// test/driver-link-goes-to-download.test.js — DRIVER-LINK-GOES-TO-DOWNLOAD (٢٥ ديسمبر ٢٠٢٦)
// البند: اللينك اللي مع السواقين (/driver/) كان بيوديهم على صفحة تحميل التطبيقات،
// فالسواق ماكانش بيوصل لشاشته اللي فيها قبول الرحلة وأزرار المراحل — والشغل كله يقف.
// التيست بيسأل السيرفر نفسه (طلب حقيقي) وبيدور في مسار السواق كود حقيقي.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('drvlink-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const { server } = require('../server');
const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const call = (method, url, body, cookie) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', accept: 'text/html', 'x-requested-with': 'app', 'content-type': 'application/json', 'content-length': String(payload.length) };
  if (cookie) req.headers.cookie = cookie;
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0; let loc = null; let ctype = '';
  const res = {
    statusCode: 200, setHeader: (k, v) => { if (String(k).toLowerCase() === 'location') loc = v; if (String(k).toLowerCase() === 'content-type') ctype = v; },
    getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s, h) => { status = s; if (h) for (const k of Object.keys(h)) { if (k.toLowerCase() === 'location') loc = h[k]; if (k.toLowerCase() === 'content-type') ctype = h[k]; } },
    write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, loc, ctype, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, loc: null, ctype: '', body: 'THROW ' + e.message }); }
});

(async () => {
  console.log('== لينك السواق بيوصل للشاشة الشغالة مش صفحة التحميل ==');
  let r = await call('GET', '/driver/');
  ok(r.status === 302, '‎/driver/ بيرد تحويل (مش صفحة تحميل)', { status: r.status, loc: r.loc });
  ok(r.loc === '/', '‎/driver/ بيودّي على الشاشة الشغالة (/)', r.loc);
  ok(String(r.loc || '').indexOf('/download') < 0, '‎/driver/ مش بيودّي على /download', r.loc);

  r = await call('GET', '/driver/#/home');
  ok(r.status === 302 && r.loc === '/', '‎/driver/#/home (لينك الإشعارات) بيوصل لنفس الشاشة', { status: r.status, loc: r.loc });

  r = await call('GET', '/driver/anything');
  ok(r.status === 302 && r.loc === '/', 'أي مسار تحت /driver/ بيعمل نفس التحويل', { status: r.status, loc: r.loc });

  console.log('== صفحة التحميل نفسها زي ما هي (مفيش ميزة اتشالت) ==');
  r = await call('GET', '/download');
  ok(r.status === 200, '‎/download لسه شغالة', { status: r.status });
  ok(/text\/html/.test(String(r.ctype || '')), '‎/download بترجّع صفحة HTML', r.ctype);

  console.log('== الشاشة اللي السواق بيلاقيها على / ==');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/if \(m\.driver\) \{ assistInit\(\); return driverApp\(\); \}/.test(APP), 'حساب السواق على / بيدخل شاشة السواق (driverApp)');
  ok(/driver\/ops\/\$\{encodeURIComponent\(t\.code\)\}\/accept/.test(APP), 'شاشة السواق فيها قبول الرحلة (driver/ops/<code>/accept)');

  console.log('== مفيش لينك سواق في السيرفر بيروح على /download ==');
  const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const drvRule = SRV.split('\n').filter((l) => /\^\\\/driver\(\\\/\|\$\)/.test(l));
  ok(drvRule.length === 1, 'قاعدة /driver/ موجودة مرة واحدة في السيرفر', drvRule.length);
  ok(drvRule.every((l) => /Location: '\/'/.test(l) && !/Location: '\/download'/.test(l)), 'قاعدة /driver/ بتحوّل على / ومش على /download', drvRule[0] && drvRule[0].slice(0, 200));

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
