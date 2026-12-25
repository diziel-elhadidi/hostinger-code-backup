'use strict';
// test/owner-link-goes-to-download.test.js — OWNER-LINK-GOES-TO-DOWNLOAD (٢٥ ديسمبر ٢٠٢٦)
// نفس عيب DRIVER-LINK-GOES-TO-DOWNLOAD بس على مسار المالك:
//   /owner/  → 301 /supplier/  → 301 /download   ⇒ صاحب العربية بيفتح اللينك فيلاقي صفحة تحميل APK.
//   /partner/ → 301 /app/partner/ ⇒ 404 (مفيش باندل partner في app-private).
// وإشعارات المالك في السيرفر كلها بتشاور على /supplier/#/... — يعني كل لينك بيوصله مكسور.
// التيست بيسأل السيرفر نفسه، وبيتأكد إن صفحة التحميل نفسها لسه موجودة (مفيش ميزة اتشالت).
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('ownlink-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const { server } = require('../server');
const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const call = (method, url) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', accept: 'text/html' };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0; let loc = null; let ctype = '';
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

// بنمشي التحويلات لحد آخر محطة (بحد أقصى ٣ خطوات) عشان نحكم على الوجهة الحقيقية
async function resolveChain(url) {
  const hops = [];
  let cur = url;
  for (let i = 0; i < 3; i++) {
    const r = await call('GET', cur);
    hops.push({ url: cur, status: r.status, loc: r.loc });
    if (r.status >= 300 && r.status < 400 && r.loc) { cur = r.loc; continue; }
    return { final: cur, status: r.status, hops };
  }
  return { final: cur, status: hops[hops.length - 1].status, hops };
}

(async () => {
  console.log('== لينك المالك بيوصل للشاشة الشغالة ==');
  let r = await call('GET', '/supplier/');
  ok(r.status === 302 && r.loc === '/', '/supplier/ بيودّي على الشاشة الشغالة (/)', { status: r.status, loc: r.loc });
  ok(String(r.loc || '').indexOf('/download') < 0, '/supplier/ مش بيودّي على /download', r.loc);

  r = await call('GET', '/supplier/#/shipment/OP-1');
  ok(r.status === 302 && r.loc === '/', 'لينك إشعار المالك (/supplier/#/shipment/..) بيوصل لنفس الشاشة', { status: r.status, loc: r.loc });

  let chain = await resolveChain('/owner/');
  ok(chain.final === '/' && chain.status === 200, '/owner/ بينتهي على الشاشة الشغالة مش صفحة تحميل', chain);
  ok(chain.hops.every((h) => String(h.loc || '').indexOf('/download') < 0), 'مفيش أي خطوة في سلسلة /owner/ بتروح على /download', chain.hops);

  chain = await resolveChain('/partner/');
  ok(chain.final === '/' && chain.status === 200, '/partner/ بينتهي على الشاشة الشغالة مش ٤٠٤', chain);

  console.log('== صفحة التحميل نفسها زي ما هي ==');
  r = await call('GET', '/download');
  ok(r.status === 200 && /text\/html/.test(String(r.ctype || '')), '/download لسه شغالة', { status: r.status, ctype: r.ctype });

  console.log('== إشعارات المالك بتشاور على مسار شغال ==');
  const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const ownLinks = SRV.match(/'\/supplier\/#\/[^']*'/g) || [];
  ok(ownLinks.length > 0, 'السيرفر بيبعت للمالك لينكات /supplier/#/…', ownLinks.length);
  ok(!/'\/download'/.test(SRV.split('\n').filter((l) => /\\\/supplier\(\\\/\|\$\)/.test(l)).join('\n')), 'قاعدة /supplier/ مابتحوّلش على /download', 'rule');

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
