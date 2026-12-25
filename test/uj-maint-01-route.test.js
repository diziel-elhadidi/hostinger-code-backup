'use strict';
// test/uj-maint-01-route.test.js — بند UJ-MAINT-01
// المشكلة: كل نداء /api/truck-maint كان بيرمي 500 (res is not defined في المعالج).
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-maint01-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }),
  } };
} catch (e) {}
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
let fails = 0;
const ok = (c, l, x) => { if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
const ins = (t, o) => { const have = new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])); };
const uid = Number(ins('users', { username: 'mt_admin', name: 'مدير صيانة', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
const tok = 'tok-mt-' + Math.random().toString(36).slice(2);
ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
const call = (method, url) => new Promise((resolve) => {
  const payload = Buffer.alloc(0);
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': '0' };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
(async () => {
  const r = await call('GET', '/api/truck-maint');
  ok(r.status !== 404, 'المسار /api/truck-maint موجود (مش 404)', r.status);
  ok(r.status !== 500, 'المسار مش بيرمي 500', r.status);
  ok(r.status === 200 || r.status === 400, 'الرد 200 أو 400 مفهوم', r.status);
  ok(!/res is not defined/i.test(r.body || ''), 'مفيش أثر لخطأ res is not defined في الرد', (r.body || '').slice(0, 120));
  console.log('\n' + (fails ? 'FAIL ' + fails : 'OK maint01'));
  process.exit(fails ? 1 : 0);
})();
