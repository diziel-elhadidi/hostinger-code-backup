'use strict';
// test/uj-client-08-sum-to-total.test.js — 2026-12-22 · UJ-CLIENT-08
// العمولة متضمّنة في نولون العميل: البنود الظاهرة لازم تجمع للإجمالي بالجنيه، ومفيش سطر «عمولة».
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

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
  const P = 'C-SUM';
  ins('parties', { code: P, name: 'عميل مجموع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000091', email: 'sum@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'sum_u', name: 'عميل مجموع', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'sum@x.co', perms: JSON.stringify({ accounts: true, map: true }) }).lastInsertRowid);
  const T = ses(U, 'sum');

  const CASES = [
    { code: 'OP-S1', c_rate: 1000, c_overnight: 100, c_det: 50, c_road: 25, c_div: 0, pct: 10 },
    { code: 'OP-S2', c_rate: 2500, c_overnight: 0, c_det: 300, c_road: 75, c_div: 200, pct: 5 },
    { code: 'OP-S3', c_rate: 800, c_overnight: 200, c_det: 0, c_road: 0, c_div: 0, pct: 0 },
  ];
  for (const c of CASES) {
    ins('offers', { code: 'OF-' + c.code, client: P, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
    ins('operations', { code: c.code, offer: 'OF-' + c.code, status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0, c_cur: 'EGP', c_rate: c.c_rate, c_overnight: c.c_overnight, c_det: c.c_det, c_road: c.c_road, c_div: c.c_div, commission_pct: c.pct, det_on: 'نعم', det_days: 1 });
  }
  D.bump();

  const K = require('../compute'); const cc = K.computeAll();
  for (const c of CASES) {
    const op = cc.maps.ops.get(c.code) || {};
    const r = await call('GET', '/api/portal/shipment/' + c.code, T); const j = J(r);
    ok(r.status === 200 && j && Array.isArray(j.breakdown), c.code + ': تفاصيل الحساب راجعة', r.status + ' ' + String(r.body).slice(0, 90));
    const bd = (j && j.breakdown) || [];
    const total = (bd.find((x) => x.l === 'الإجمالي') || {}).v;
    const lines = bd.filter((x) => x.k !== 'sum' && x.k !== 'num' && x.l !== 'الإجمالي').reduce((a, x) => a + (Number(x.v) || 0), 0);
    ok(!bd.some((x) => String(x.l).indexOf('عمولة') >= 0), c.code + ': مفيش سطر عمولة', bd.map((x) => x.l));
    ok(Math.abs(total - op.client_price) < 0.005, c.code + ': الإجمالي = client_price', { total: total, cp: op.client_price });
    ok(Math.abs(lines - total) < 0.02, c.code + ': مجموع البنود الظاهرة = الإجمالي', { lines: lines, total: total, gap: +(total - lines).toFixed(2) });
    ok((Number(op.commission_amt) || 0) === 0 || lines > 0, c.code + ': فيه بنود موجبة', lines);
  }

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
