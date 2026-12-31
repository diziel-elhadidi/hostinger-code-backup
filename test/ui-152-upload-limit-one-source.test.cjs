'use strict';
// UI-152 — الواجهة بتسمح بملف ٢٠ ميجا، والسيرفر كان بيقرا الرفع بـ١٢ ميجا (يعني ملف ~٩ ميجا).
//   والنتيجة إن صور الموبايل بتترفض على السيرفر بعد ما الواجهة قبلتها، وأحيانًا بترجع «فشل الشبكة».
//   الفحص: (١) حد واحد مشترك (٢) جسم ١٣ ميجا (أكبر من الحد القديم) بيوصل للمسار ومش بيترفض بالحجم.
//   node test/ui-152-upload-limit-one-source.test.cjs
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const U = require('./_uiharness.js'); U.makeEnv('ui152up');
require('../db'); const { server } = require('../server');
const UL = require('../uploadlimits');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };

function post(port, p, body) {
  return new Promise((resolve) => {
    const payload = Buffer.from(JSON.stringify(body));
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(payload.length), 'x-requested-with': 'app' } }, (rs) => {
      let s = ''; rs.on('data', (c) => { s += c; }); rs.on('end', () => resolve({ status: rs.statusCode, body: s.slice(0, 160) }));
    });
    rq.on('error', (e) => resolve({ status: 0, body: String(e.message) }));
    rq.end(payload);
  });
}

(async () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok('مفيش حد رفع قديم مكتوب في السيرفر (12e6)', !/readBody\(req, 12e6\)/.test(SRC), 'hardcoded');
  ok('السيرفر بياخد الحد من uploadlimits', /require\('\.\/uploadlimits'\)\.BODY_MAX/.test(SRC), 'source');
  ok('حد الملف ٢٠ ميجا زي الواجهة', UL.FILE_MAX === 20 * 1024 * 1024, UL.FILE_MAX);
  ok('حد الجسم يكفي ملف ٢٠ ميجا base64', UL.BODY_MAX > 20 * 1024 * 1024 * 1.3, (UL.BODY_MAX / 1048576).toFixed(1) + ' ميجا');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok('الواجهة بتقيس بنفس الرقم (٢٠ ميجا)', /20 \* 1024 \* 1024/.test(APP), 'client');

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  // جسم ١٣ ميجا — أكبر من الحد القديم (١٢) وأصغر من الجديد: لازم يوصل للمسار (٤٠١/٤٠٣) مش ٤١٣
  const big = { data: 'x'.repeat(13 * 1024 * 1024) };
  const r = await post(port, '/api/drivers/me/uploads', big);
  ok('جسم ١٣ ميجا مش بيترفض بالحجم (مش ٤١٣)', r.status !== 413, 'status=' + r.status + ' ' + String(r.body).slice(0, 80));
  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
