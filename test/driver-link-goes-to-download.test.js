'use strict';
// test/driver-link-goes-to-download.test.js — DRIVER-LINK-GOES-TO-DOWNLOAD (٢٥ ديسمبر ٢٠٢٦)
// اتحدّث ١ يناير ٢٠٢٧ (DRIVER-PORTAL-0101، قرار محمد «اعمله بوابة»): /driver/ بقت بوابة ويب ٢٠٠، مش ٣٠١ على /download.
// البند: اللينك اللي مع السواقين (/driver/) كان بيوديهم على صفحة تحميل التطبيقات،
// فالسواق ماكانش بيوصل لشاشته اللي فيها قبول الرحلة وأزرار المراحل — والشغل كله يقف.
// التيست بيسأل السيرفر نفسه (طلب حقيقي) وبيدور في مسار السواق كود حقيقي.
// اتحدّث ٢٩ ديسمبر بأمر الأب — كان 302 → / ، وبقى 301 → /download زي /app/owner بالظبط.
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
  console.log('== DRIVER-PORTAL-0101 (١ يناير ٢٠٢٧): لينك السواق بيفتح بوابته، مش صفحة تحميل ==');
  let r = await call('GET', '/driver/');
  ok(r.status === 200, '‎/driver/ بيرد صفحة (٢٠٠) مش تحويل', { status: r.status, loc: r.loc });
  ok(!r.loc, '‎/driver/ مبقاش فيه تحويل على /download', r.loc);
  ok(/app-manifest\/driver\.json/.test(r.body || ''), '‎/driver/ بيخدم صفحة بوابة السواق (مانيفست السواق)', (r.body || '').slice(0, 120));

  r = await call('GET', '/driver/#/home');
  ok(r.status === 200, '‎/driver/#/home (لينك الإشعارات) بيفتح البوابة', { status: r.status, loc: r.loc });

  r = await call('GET', '/driver/anything');
  ok(r.status === 404 && !r.loc, 'المسارات الفرعية الغريبة تحت /driver/ ٤٠٤ ومش بتحوّل على /download', { status: r.status, loc: r.loc });

  r = await call('GET', '/driver');
  ok(r.status === 302 && r.loc === '/driver/', '‎/driver من غير شرطة بيوجّه على /driver/', { status: r.status, loc: r.loc });

  console.log('== مدخل النقلة بالتوكن زي ما هو ==');
  r = await call('GET', '/t/' + 'a'.repeat(30));
  ok(r.status === 200 && /text\/html/.test(String(r.ctype || '')), '‎/t/<token> لسه صفحة النقلة', { status: r.status, ctype: r.ctype });

  console.log('== صفحة التحميل نفسها زي ما هي (مفيش ميزة اتشالت) ==');
  r = await call('GET', '/download');
  ok(r.status === 200, '‎/download لسه شغالة', { status: r.status });
  ok(/text\/html/.test(String(r.ctype || '')), '‎/download بترجّع صفحة HTML', r.ctype);

  console.log('== بوابة السواق في الواجهة ==');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/if \(m\.driver\) \{ assistInit\(\); try \{ ntfStart\(\); \} catch \(e\) \{ \} return driverApp\(\); \}/.test(APP), 'حساب السواق بيدخل شاشة السواق (driverApp) ومعاه إشعاراته');
  ok(/driver\/ops\/\$\{encodeURIComponent\(t\.code\)\}\/accept/.test(APP), 'شاشة السواق فيها قبول الرحلة (driver/ops/<code>/accept)');
  ok(/const DRV_TABS = \[\['', 'الرئيسية'\], \['trips', 'رحلاتي'\], \['custody', 'العهدة'\], \['notifs', 'الإشعارات'\], \['me', 'بياناتي'\], \['money', 'مستحقاتي'\]\]/.test(APP), 'بوابة السواق فيها أقسام: الرئيسية · رحلاتي · العهدة · الإشعارات · بياناتي · مستحقاتي');
  ok(/function drawDriverMoney\(\)/.test(APP) && /d\.pay && d\.pay\.visible/.test(APP), 'قسم المستحقات بيتخبى غير لما السيرفر يقول إن المالك أظهرها');

  console.log('== السيرفر مبقاش بيحوّل السواق على صفحة تحميل ==');
  const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const drvRule = SRV.split('\n').filter((l) => /Location: '\/download'/.test(l) && /\/driver/.test(l));
  ok(drvRule.length === 0, 'مفيش قاعدة بتحوّل /driver على /download', drvRule.length);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
