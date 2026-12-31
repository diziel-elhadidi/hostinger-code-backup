'use strict';
// test/uj-err-01-client-errors-portal.test.js — 2026-12-22 · UJ-ERR-01
// حساب عميل (role=portal) يسجل خطأ من التطبيق: 200 + صف في client_errors.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0, passes = 0;   // ZERO-CHECKS: العدّاد كان بيعرف الفشل بس، فالملخص كان «ALL PASS» بلا رقم
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('✓ ' + l); } };

const DIR = require('./_drill').mk('claimtruck-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234';

const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};

const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
try { require('../claimstore').ensure(); } catch (e) {}
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };

const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = {
    statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const P = 'C-ERR';
  ins('parties', { code: P, name: 'عميل أخطاء', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000061', email: 'er@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'err_u', name: 'عميل أخطاء', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'er@x.co', perms: JSON.stringify({ accounts: true }) }).lastInsertRowid);
  const T = ses(U, 'erru');
  let r = await call('POST', '/api/client-errors', T, { kind: 'api', screen: 'orders', action: 'create', status: 500, message: 'boom' });
  console.log('STATUS', r.status, String(r.body).slice(0, 200));
  ok(r.status === 200, 'POST /api/client-errors لحساب عميل = 200', r.status + ' ' + String(r.body).slice(0, 140));
  let n = 0; try { n = Number(D.db.prepare("SELECT COUNT(*) c FROM client_errors").get().c); } catch (e) { n = -1; }
  ok(n >= 1, 'الخطأ اتسجل في client_errors', n);
  r = await call('POST', '/api/client-errors', null, { kind: 'api', message: 'anon' });
  ok(r.status === 401 || r.status === 403, 'من غير جلسة = مرفوض', r.status);
  console.log(fails ? ('\nFAILED=' + fails + ' · نجح ' + passes) : ('\nALL PASS — نجح ' + passes + ' · فشل 0'));
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
