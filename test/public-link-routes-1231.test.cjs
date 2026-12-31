// PUBLIC-LINK-404 — عيب من عمود مفتوح أ (٣١ ديسمبر ٢٠٢٦): السيرفر بيبعت للعميل لينكات ومكانش بيخدمها.
//   (١) /api/track-share بيرجّع url = /w/<wtoken> — و GET /w/<token> كان ٤٠٤ مطابق لأي مسار عشوائي.
//   (٢) GET /portal كان ٤٠٤ رغم إن /client/ و /app/client/ شغالين.
// الفحص بيشتغل على السيرفر الحقيقي (server.emit('request'))، مش على الكود بالنص.
const H = require('./_evharness').boot('public-link-routes');
const D = H.D, assert = require('assert');
const { Readable } = require('node:stream');
const { server } = require('../server');

const raw = (method, url, headers) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]);
  req.method = method; req.url = url;
  req.headers = Object.assign({ host: '127.0.0.1' }, headers || {});
  req.socket = { remoteAddress: '127.0.0.1' };
  let status = 0, hdrs = {};
  const chunks = [];
  const res = {
    statusCode: 200, setHeader: (k, v) => { hdrs[String(k).toLowerCase()] = v; }, getHeader: (k) => hdrs[String(k).toLowerCase()],
    removeHeader: () => {}, writeHead: (s, h) => { status = s; if (h) for (const k of Object.keys(h)) hdrs[k.toLowerCase()] = h[k]; },
    write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, headers: hdrs, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, headers: {}, body: 'THROW ' + e.message }); }
});

(async () => {
  // نقلة حقيقية + توكن مشاركة حقيقي من نفس الدالة اللي /api/track-share بينده عليها
  H.ins('parties', { code: 'CL-W1', name: 'عميل لينك', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('operations', { code: 'OP-W1', client: 'CL-W1', client_name: 'عميل لينك', status: 'جاري التنفيذ', approval: 'معتمد',
    from_place: 'القاهرة', to_place: 'أسيوط', start_date: '2026-12-28', delivery_date: '2027-01-05', is_test: 0 });
  D.bump();
  const TR = require('../track');
  const L = TR.ensureWatch('OP-W1', 'tester');
  assert.ok(L && L.wtoken, 'توكن المشاركة اتعمل');

  const good = await raw('GET', '/w/' + L.wtoken);
  assert.strictEqual(good.status, 200, 'GET /w/<wtoken> بيرد ٢٠٠ — الفعلي ' + good.status);
  assert.ok(/text\/html/.test(String(good.headers['content-type'] || '')), 'الرد صفحة HTML');
  assert.ok(/تتبع الشحنة/.test(good.body), 'الصفحة صفحة تتبع الشحنة');
  assert.ok(/noindex/.test(String(good.headers['x-robots-tag'] || '')), 'الصفحة noindex');

  const bad = await raw('GET', '/w/' + 'z'.repeat(32));
  assert.strictEqual(bad.status, 404, 'توكن مش موجود ⇒ ٤٠٤ — الفعلي ' + bad.status);

  D.db.prepare('UPDATE track_links SET revoked=1 WHERE id=?').run(L.id); D.bump();
  const revoked = await raw('GET', '/w/' + L.wtoken);
  assert.strictEqual(revoked.status, 404, 'توكن متلغي ⇒ ٤٠٤ — الفعلي ' + revoked.status);

  const portal = await raw('GET', '/portal');
  assert.strictEqual(portal.status, 302, 'GET /portal بيوجّه (٣٠٢) — الفعلي ' + portal.status);
  assert.strictEqual(portal.headers.location, '/app/client/', 'الوجهة بوابة العميل — الفعلي ' + portal.headers.location);

  const client = await raw('GET', '/app/client/');
  assert.ok([200, 301, 302].includes(client.status), 'بوابة العميل نفسها شغالة — الفعلي ' + client.status);

  console.log('PUBLIC-LINK-ROUTES PASS ' + JSON.stringify({ w: good.status, bad: bad.status, revoked: revoked.status, portal: portal.status + '→' + portal.headers.location, client: client.status }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
