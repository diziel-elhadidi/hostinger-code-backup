'use strict';
// test/health-fresh-sharp.test.js — HEALTH-FRESH (دليل أحدّ)
// التلات عيوب: كاش ١٥ ثانية (حالة من ذكرى)، مفيش started_at/uptime_s، وdegraded بلا سبب.
// الأب: c2a1ebe^ (CACHE_MS=15000، مفيش started_at/uptime_s) · البناء: c2a1ebe.
// HEALTH-FRESH-CONTRACT (٣١ ديسمبر ٢٠٢٦، قرار main): الكاش ١٥ ثانية **سلوك مقصود** — الإندبوينت عام
// وكاش قصير بيحميه من الإغراق (health.js:8). العقد الصح: قراءة عادية = من الكاش (نفس اللقطة)،
// و`?fresh=1` = حالة جديدة فورًا. التيست بيقيس الاتنين، مش بيطلب من الكاش يبقى ثانية.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-healthfresh-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const call = (method, url) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'content-length': '0' }; req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const a = await call('GET', '/api/health');
  ok(a.status === 200 || a.status === 503, '/api/health بيرد ٢٠٠/٥٠٣', a.status);
  const j = J(a) || {};
  ok(/^\d{4}-\d{2}-\d{2}T/.test(String(j.started_at)), 'الرد فيه started_at (وقت الإقلاع)', j.started_at);
  ok(typeof j.uptime_s === 'number' && j.uptime_s >= 0, 'الرد فيه uptime_s رقم', j.uptime_s);
  if (j.status && j.status !== 'ok') ok(Array.isArray(j.reasons) && j.reasons.length > 0, 'الحالة مش ok = فيه reasons بأسماء الشروط', j.reasons);
  else ok(true, 'الحالة ok — مفيش reasons مطلوبة');

  await new Promise((r) => setTimeout(r, 1300));
  const b = await call('GET', '/api/health');
  const j2 = J(b) || {};
  ok(String(j2.ts) === String(j.ts), 'القراءة العادية بعد ١.٣ ثانية بترجع نفس اللقطة (كاش ١٥ ثانية مقصود)', { first: j.ts, second: j2.ts });
  ok(Number(j2.cache_age_ms) >= 1200, 'cache_age_ms بيعكس عمر اللقطة (مش صفر مزيف)', j2.cache_age_ms);
  // و`fresh=1` لازم يكسر الكاش فورًا — ده العقد اللي بيمنع «حالة من ذكرى» لما حد بيشخّص
  const c = await call('GET', '/api/health?fresh=1');
  const j3 = J(c) || {};
  ok(String(j3.ts) !== String(j.ts), '?fresh=1 بيرجّع حالة جديدة فورًا', { cached: j.ts, fresh: j3.ts });
  ok(Number(j3.cache_age_ms) === 0 || j3.cache_age_ms == null, '?fresh=1 مابيرجعش عمر كاش قديم', j3.cache_age_ms);

  console.log('\nHEALTH-FRESH: ' + pass + ' passed, ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
