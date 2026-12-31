// PROD-INDEX-HTML-STALE-SEO (٢٩ ديسمبر ٢٠٢٦): صفحة رئيسية واحدة + canonical واحد.
// بيتشغّل على السيرفر الحقيقي (نفس نمط staff-route-serves-app).
const http = require('http');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { server } = require(path.join(ROOT, 'server.js'));

function get(port, p, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: headers || {} }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b }));
    });
    req.on('error', reject); req.end();
  });
}
const canonicals = (html) => (String(html).match(/<link rel="canonical"[^>]*>/g) || []);
const hrefs = (html) => canonicals(html).map((t) => (t.match(/href="([^"]*)"/) || [])[1]);

let pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' — ' + extra : '')); } }

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    // ١) /index.html بيفتح (مش ٣٠١) — هو اللي بيخدم التطبيق اللي فيه #login و#signup
    const ix = await get(port, '/index.html');
    ok(ix.status === 200, '١) /index.html بتفتح (٢٠٠) — مسار دخول العميل', ix.status);
    ok(hrefs(ix.body)[0] === 'https://diziel.com/', '١ب) و«/» و«/index.html» نفس الـcanonical', hrefs(ix.body)[0]);

    // ٢) «/» ⇒ ٢٠٠ ووسم canonical واحد على diziel.com مهما كان Host
    const home = await get(port, '/');
    ok(home.status === 200, '٢) «/» بتفتح (٢٠٠)', home.status);
    ok(canonicals(home.body).length === 1, '٣) «/» فيها وسم canonical واحد', canonicals(home.body).length);
    ok(hrefs(home.body)[0] === 'https://diziel.com/', '٤) canonical الرئيسية https://diziel.com/', hrefs(home.body)[0]);

    // ٥) نفس الصفحة على Host تاني (الداشبورد) — الـcanonical ما بيتغيّرش
    const homeDash = await get(port, '/', { Host: 'dashboard.diziel.app' });
    ok(hrefs(homeDash.body)[0] === 'https://diziel.com/', '٥) «/» على Host=dashboard.diziel.app ⇒ نفس الـcanonical', hrefs(homeDash.body)[0]);
    ok(canonicals(homeDash.body).length === 1, '٦) ووسم واحد برضه على الداشبورد', canonicals(homeDash.body).length);

    // ٧) /terms ⇒ وسم واحد
    const terms = await get(port, '/terms');
    ok(terms.status === 200, '٧) /terms بتفتح (٢٠٠)', terms.status);
    ok(canonicals(terms.body).length === 1, '٨) /terms فيها canonical واحد (كان اتنين)', canonicals(terms.body).length);
    ok(/^https:\/\/diziel\.com\/terms/.test(hrefs(terms.body)[0] || ''), '٩) canonical /terms على diziel.com', hrefs(terms.body)[0]);
  } catch (e) {
    fail++; console.log('✗ استثناء: ' + (e && e.message));
  }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
