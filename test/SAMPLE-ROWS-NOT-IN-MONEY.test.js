'use strict';
// ============================================================================
// SAMPLE-ROWS-NOT-IN-MONEY — الصفوف التجريبية ممنوعة في الكيانات المالية
// قرار محمد ١ يناير ٢٠٢٧: في المالي «فاضية» أصدق من «صف مقترح»؛ وفي غير المالي تفضل بوسم.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-detdecl-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]);
  req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
  req.method = method; req.url = url; req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  let status = 200; const chunks = [];
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const row = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(code);
const K = require('../compute');

(async () => {
  const U = Number(ins('users', { username: 'smp_admin', name: 'أدمن عيّنة', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'smp@x.co' }).lastInsertRowid);
  const tok = 'tok-smp-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  // صفوف تجريبية في جدول dash_sample لكيان مالي ولكيان غير مالي
  const payload = JSON.stringify([{ code: 'SMP-1', name: 'صف مقترح ١' }, { code: 'SMP-2', name: 'صف مقترح ٢' }]);
  D.db.exec('CREATE TABLE IF NOT EXISTS dash_sample (entity TEXT PRIMARY KEY, payload TEXT NOT NULL, at TEXT)');
  D.db.prepare('INSERT OR REPLACE INTO dash_sample(entity,payload,at) VALUES(?,?,?)').run('expenses', payload, new Date().toISOString());
  D.db.prepare('INSERT OR REPLACE INTO dash_sample(entity,payload,at) VALUES(?,?,?)').run('drivers', payload, new Date().toISOString());
  D.bump();

  // ١) كيان مالي (expenses) فاضي ⇒ مفيش حقن
  const m = await call('GET', '/api/expenses', tok, null);
  const jm = J(m); const rowsM = Array.isArray(jm) ? jm : ((jm && jm.rows) || []);
  ok(m.status === 200 && rowsM.length === 0, '١) المصروفات فاضية ⇒ مفيش صفوف تجريبية', { s: m.status, n: rowsM.length });
  ok(!rowsM.some((r) => String(r.code || '').startsWith('SMP-')), '١) ومفيش أي SMP في المالي', rowsM.map((r) => r.code).slice(0, 4));

  // ٢) كيان غير مالي (drivers) فاضي ⇒ الصفوف التجريبية بتظهر بوسمها
  const d = await call('GET', '/api/drivers', tok, null);
  const jd = J(d); const rowsD = Array.isArray(jd) ? jd : ((jd && jd.rows) || []);
  ok(d.status === 200 && rowsD.length > 0, '٢) السواقين: الصفوف التجريبية بتظهر', { s: d.status, n: rowsD.length });
  ok(rowsD.every((r) => r._sample === 1), '٢) وكلها موسومة _sample=1', rowsD.map((r) => r._sample));

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
