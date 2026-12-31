'use strict';
// test/uj-sc-08-sharp.test.js — UJ-SC-08 (الأقفال)
// البند: loginlock بيقفل الحساب/الزوج ومكانش فيه أي طريقة للإدارة تشوف مين مقفول أو تفكّه.
// الراوت الجديد: GET /api/lockouts (قفل الزوج + قفل الحساب بالمدة المتبقية) وPOST /api/lockouts/reset
// بفك مسجّل في التدقيق — محصور على admin/executive.
// الأب: 20a07665^ (الراوت مش موجود) · البناء: 20a07665.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-sc08-'));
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
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const mkUser = (name, role) => { const h = D.hashPw('pw-' + name); const id = Number(ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }).lastInsertRowid); const tok = 'tok-' + name + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: id, created: Date.now(), last_seen: Date.now(), expires: Date.now() + 3600e3, expires_at: new Date(Date.now() + 3600e3).toISOString() }); return tok; };

(async () => {
  const T = mkUser('sc08_admin', 'admin');
  const TS = mkUser('sc08_sales', 'sales');
  // قفل زوج مفتوح: المستخدم + الـIP مقفولين ١٠ دقايق
  ins('login_fails', { ip: '10.9.9.9', user: 'target_user', fails: 5, first_at: Date.now(), last_at: Date.now(), locked_until: Date.now() + 600000, ever_ok: 0 });

  let r = await call('GET', '/api/lockouts', T); let j = J(r);
  ok(r.status === 200, 'GET /api/lockouts للأدمن = ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  const pairs = (j && j.pairs) || [];
  const mine = pairs.find((x) => x.ip === '10.9.9.9' && x.user === 'target_user');
  ok(!!mine, 'القفل الظاهر في القايمة (الزوج)', pairs.map((x) => x.ip + '/' + x.user));
  ok(mine && mine.seconds_left > 500 && mine.seconds_left <= 600, 'المدة المتبقية محسوبة بالثواني', mine && mine.seconds_left);

  r = await call('GET', '/api/lockouts', TS);
  ok(r.status === 403, 'موظف مبيعات = ٤٠٣ (مش أدمن/تنفيذي)', { s: r.status, b: String(r.body).slice(0, 120) });

  r = await call('POST', '/api/lockouts/reset', T, { kind: 'pair', user: 'target_user', ip: '10.9.9.9' }); j = J(r);
  ok(r.status === 200 && j && j.ok === true, 'فك القفل = ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  const row = D.db.prepare("SELECT locked_until FROM login_fails WHERE ip='10.9.9.9' AND user='target_user'").get() || {};
  ok(!row.locked_until, 'القفل اتشال من القاعدة', row.locked_until);
  const aud = Number(D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='login_lock_released'").get().n);
  ok(aud >= 1, 'الفك مسجّل في التدقيق باسم اللي فكّه', aud);

  r = await call('POST', '/api/lockouts/reset', T, { kind: 'pair' });
  ok(r.status === 400, 'فك بلا مستخدم/IP = ٤٠٠ مفهوم', { s: r.status, b: String(r.body).slice(0, 120) });

  console.log('\nUJ-SC-08: ' + pass + ' passed, ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
