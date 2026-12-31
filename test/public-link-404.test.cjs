'use strict';
// PUBLIC-LINK-404-W-TOKEN-PORTAL — «رابطين عامين بيرجّعوا 404: /w/<token> و/portal».
//   الفحص: سيرفر حقيقي + طلبات مجهولة (بدون جلسة) على المسارين.
//   المطلوب: المسار يرد رد مفهوم (200 صفحة/تحويل/401 رسالة) — مش 404 «Not found» خام.
const http = require('node:http');
const U = require('./_uiharness.js'); U.makeEnv('pub404');
require('../db'); const { server } = require('../server');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
const get = (port, p) => new Promise((r) => { const rq = http.request({ host: '127.0.0.1', port, path: p, headers: { 'x-requested-with': 'app' } }, (rs) => { const c = []; rs.on('data', x => c.push(x)); rs.on('end', () => r({ st: rs.statusCode, loc: rs.headers.location || '', body: Buffer.concat(c).toString().slice(0, 120) })); }); rq.on('error', e => r({ st: 0, body: e.message })); rq.end(); });
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const w = await get(port, '/w/testtoken123');
  const rnd = await get(port, '/random-path-xyz-987');
  ok('/w/<token> مسار موجود (مش نفس 404 العام)', !(w.st === rnd.st && w.body === rnd.body), 'w=' + w.st + ' random=' + rnd.st + ' نفس الرد=' + (w.body === rnd.body));
  const p2 = await get(port, '/portal');
  ok('/portal مسار موجود (مش 404)', p2.st !== 404, 'status=' + p2.st + ' loc=' + p2.loc);
  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
