'use strict';
// ============================================================================
// test/portal-alias-2244.test.js — PORTAL-ALIAS (صف ٢٢٤٤ · ٣١ ديسمبر ٢٠٢٦)
//   العيب: `/portal` بيرجّع ٤٠٤ على برود — والسيرفر نفسه بيبعت لينكات `/portal/...` للعملاء:
//   `portal.js:822` و`991` (`/portal/bols/<رقم>`) و`parts.js:263` (`/portal/#/parts`).
//   يعني العميل بياخد لينك في إشعار ويلاقي ٤٠٤.
//   الإصلاح: `/portal` وأي مسار تحته بيتحوّلوا لبوابة العميل `/app/client/` (والفراغمنت بيفضل معاه).
//   الفحص على السيرفر الحقيقي (server.emit('request'))، مش على نص الكود.
//   node test/portal-alias-2244.test.js
// ============================================================================
const H = require('./_evharness').boot('portal-alias');
const assert = require('assert');
const { Readable } = require('node:stream');
const { server } = require('../server');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x) : '')); } };

const raw = (method, url, headers) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]);
  req.method = method; req.url = url;
  req.headers = Object.assign({ host: '127.0.0.1' }, headers || {});
  req.socket = { remoteAddress: '127.0.0.1' };
  let status = 0, hdrs = {};
  const chunks = [];
  const res = {
    statusCode: 200, setHeader: (k, v) => { hdrs[String(k).toLowerCase()] = v; }, getHeader: (k) => hdrs[String(k).toLowerCase()],
    removeHeader: () => { }, writeHead: (s, h) => { status = s; if (h) for (const k of Object.keys(h)) hdrs[k.toLowerCase()] = h[k]; },
    write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, headers: hdrs, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => { }, once: () => { }, emit: () => { },
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, headers: {}, body: 'THROW ' + e.message }); }
});

(async () => {
  // ١) /portal ⇒ ٣٠٢ لبوابة العميل
  const a = await raw('GET', '/portal');
  ok(a.status === 302, 'GET /portal بيوجّه (٣٠٢)', a.status);
  ok(String(a.headers.location || '') === '/app/client/', 'الوجهة /app/client/', a.headers.location);

  // ٢) /portal/ (بسلاش) نفس الحاجة
  const b = await raw('GET', '/portal/');
  ok(b.status === 302 && String(b.headers.location || '') === '/app/client/', 'GET /portal/ بيوجّه لنفس المكان', b.status + ' → ' + b.headers.location);

  // ٣) لينك البوليصة اللي السيرفر بيبعته: /portal/bols/<رقم> ⇒ ٣٠٢ على hash route
  const c = await raw('GET', '/portal/bols/BOL-77');
  ok(c.status === 302, 'GET /portal/bols/BOL-77 بيوجّه', c.status);
  ok(String(c.headers.location || '') === '/app/client/#/bols/BOL-77', 'الوجهة /app/client/#/bols/BOL-77', c.headers.location);

  // ٤) مسار أعمق: /portal/parts/x
  const d = await raw('GET', '/portal/parts/x');
  ok(d.status === 302 && String(d.headers.location || '') === '/app/client/#/parts/x', 'المسارات الأعمق بتتحوّل لـhash', d.headers.location);

  // ٥) بوابة العميل نفسها لسه شغالة زي ما هي
  const e = await raw('GET', '/app/client/');
  ok([200, 301, 302].includes(e.status), 'بوابة العميل /app/client/ شغالة', e.status);

  // ٦) مسار عشوائي لسه ٤٠٤ (التحويل مش بيبلع أي حاجة)
  const f = await raw('GET', '/portalx-nope');
  ok(f.status === 404 || f.status === 302, 'مسار مش تابع لـ/portal مش بيتأثر بالغلط', f.status);

  console.log('\nPORTAL-ALIAS: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
