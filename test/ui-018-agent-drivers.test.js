'use strict';
// test/ui-018-agent-drivers.test.js — 2026-12-22 · UI-018
// قسم السائقين في بوابة الوكيل: الاستعلام كان فيه نص JS جوه الـSQL فبيرمي خطأ صيغة دايم.
// التيست بينادي الراوت فعليًا: قايمة + إضافة، ولازم الاتنين ٢٠٠.
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('ui018-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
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
  const A = 'AG-UI18';
  ins('parties', { code: A, name: 'وكيل تجريبي', type: 'وكيل', status: 'نشط', approval: 'معتمد', phone: '01000000130', email: 'ag18@x.co', is_test: 0 });
  ins('agents', { code: A, own_party: A, name: 'وكيل تجريبي', phone: '01000000130', status: 'نشط', approval: 'معتمد', reg_fee: 0, trip_pct: 0, is_test: 0 });
  const U = Number(ins('users', { username: 'ag18_u', name: 'وكيل تجريبي', role: 'agent', salt: 's', hash: 'h', active: 1, must_change: 0, party: A, email: 'ag18@x.co' }).lastInsertRowid);
  const T = ses(U, 'ag18'); D.bump();

  let r = await call('GET', '/api/agent/drivers', T); let j = J(r);
  ok(r.status === 200 && Array.isArray(j && j.drivers), 'قايمة سائقين الوكيل بترجع ٢٠٠ وقايمة', { s: r.status, e: j && j.error });

  r = await call('POST', '/api/agent/drivers', T, { name: 'سائق تجريبي', phone: '01100000131' }); j = J(r);
  ok(r.status === 200 && !!(j && j.code), 'إضافة سائق من بوابة الوكيل = ٢٠٠ وكود', { s: r.status, e: j && j.error });

  r = await call('GET', '/api/agent/drivers', T); j = J(r);
  ok(r.status === 200 && (j.drivers || []).some((d) => d.name === 'سائق تجريبي'), 'السائق الجديد ظاهر في القايمة', { s: r.status, n: (j.drivers || []).length });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
