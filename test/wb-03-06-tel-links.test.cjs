'use strict';
// WB-03-06-TEL-LINKS-EXIST: التيست بيثبت العيب — مفيش روابط tel: على موقع برود
const N = require('./_named')('WB-03-06-TEL-LINKS-EXIST');
const https = require('node:https');
const get = (url, hop) => new Promise((res, rej) => {
  https.get(url, { headers: { 'user-agent': 'Mozilla/5.0' } }, (r) => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && (hop || 0) < 4) { r.resume(); return res(get(new URL(r.headers.location, url).href, (hop || 0) + 1)); }
    let b = ''; r.on('data', (c) => b += c); r.on('end', () => res({ status: r.statusCode, body: b, url }));
  }).on('error', rej);
});
(async () => {
  const pages = ['https://diziel.app/', 'https://diziel.com/', 'https://diziel.com/quote'];
  const seen = [];
  for (const u of pages) {
    const r = await get(u);
    const links = (r.body.match(/tel:[^"'\s>]+/g) || []);
    seen.push({ url: r.url || u, status: r.status, tel: links.length });
  }
  console.log('PAGES ' + JSON.stringify(seen));
  const total = seen.reduce((n, x) => n + x.tel, 0);
  N.ok(total === 0, 'مفيش أي رابط tel: على صفحات الموقع (العيب مقيس)', total);
  N.done();
})();
