'use strict';
// test/uj-maint-01-sharp.test.js — UJ-MAINT-01 (دليل أحدّ)
// البند: كل نداء /api/truck-maint كان بيرمي 500 («res is not defined» في truckmaint.js).
// المطلوب: الراوت يرد 200 على القراءة و400 مفهوم على الخطأ — مفيش 500 ومفيش استثناء.
// الأب: 07b10146^ (المسار مكسور) · البناء: 07b10146.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-maint01s-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const U = Number(ins('users', { username: 'maint01s_ops', name: 'تشغيل صيانة', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
  const T = ses(U, 'maint01s');
  ins('trucks', { code: 'TR-S01', head_plate: 'TRK-S01', status: 'متاحة', is_test: 0 });
  ins('operations', { code: 'OP-S01', offer: 'OF-S01', truck: 'TR-S01', status: 'تم التسليم', start_date: '2026-12-01', delivery_date: '2026-12-05', odo_start: 100000, odo_end: 121000, is_test: 0 });
  D.bump();

  let r = await call('GET', '/api/truck-maint', T);
  ok(r.status === 200, 'GET /api/truck-maint = 200 (مش 500)', { s: r.status, b: String(r.body).slice(0, 200) });
  ok(!/res is not defined/.test(String(r.body)), 'مفيش «res is not defined» في الرد', String(r.body).slice(0, 120));
  const j = J(r);
  ok(j && j.intervals && Object.keys(j.intervals).length > 0, 'الرد فيه دوريات الصيانة', j && j.intervals);

  r = await call('GET', '/api/truck-maint/TR-S01', T);
  ok(r.status === 200, 'GET /api/truck-maint/<كود> = 200', { s: r.status, b: String(r.body).slice(0, 160) });

  r = await call('POST', '/api/truck-maint', T, {});
  ok(r.status === 400, 'POST فاضي = 400 مفهوم مش 500', { s: r.status, b: String(r.body).slice(0, 160) });

  console.log('\nUJ-MAINT-01: ' + pass + ' passed, ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
