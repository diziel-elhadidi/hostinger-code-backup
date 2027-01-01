'use strict';
// test/uj-score-05-1-client-docscore.test.js — 2026-12-22 · UJ-SCORE-05-1
// العميل يشوف نسبة توثيق العربية المسندة له: الراوت GET /api/docscore/client كان موجود ومحدش بيناديه.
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
  const PA = 'C-SA', PB = 'C-SB';
  ins('parties', { code: PA, name: 'عميل أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000021', email: 'sa@x.co', is_test: 0 });
  ins('parties', { code: PB, name: 'عميل ب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000022', email: 'sb@x.co', is_test: 0 });
  const UA = Number(ins('users', { username: 'ds_a', name: 'عميل أ', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'sa@x.co', perms: JSON.stringify({ accounts: true }) }).lastInsertRowid);
  const US = Number(ins('users', { username: 'ds_s', name: 'موظف', role: 'admin', active: 1, email_verified: 1, email: 'ds@x.co', password: D.hashPw('pw') }).lastInsertRowid);
  const TA = ses(UA, 'dsa'), TS = ses(US, 'dss');
  ins('trucks', { code: 'TR-SA1', head_plate: 'SA-111', plate: 'SA-111', status: 'نشط', owner1: PA, is_test: 0 });
  ins('trucks', { code: 'TR-SB1', head_plate: 'SB-222', plate: 'SB-222', status: 'نشط', owner1: PB, is_test: 0 });
  ins('offers', { code: 'OF-SA1', client: PA, status: 'تم الاتفاق', is_test: 0 });
  ins('offers', { code: 'OF-SB1', client: PB, status: 'تم الاتفاق', is_test: 0 });
  ins('operations', { code: 'OP-SA1', offer: 'OF-SA1', truck: 'TR-SA1', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-SB1', offer: 'OF-SB1', truck: 'TR-SB1', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 });

  // ١) العميل يشوف نسبة عربيته
  let r = await call('GET', '/api/docscore/client', TA); let j = J(r);
  ok(r.status === 200, 'GET /api/docscore/client = 200 للعميل', r.status + ' ' + String(r.body).slice(0, 120));
  const tr = (j && j.trucks) || [];
  ok(tr.length === 1, 'عربية العميل أ بس', tr.map((x) => x.truck));
  const t1 = tr[0] || {};
  ok(t1.truck === 'TR-SA1', 'كود العربية صح', t1.truck);
  ok(typeof t1.score === 'number', 'النسبة رقم', t1.score);
  ok(Array.isArray(t1.missing), 'النواقص قايمة', t1.missing);
  ok(t1.ready === false || t1.ready === true, 'جاهزية العربية موجودة', t1.ready);
  ok(!tr.some((x) => x.truck === 'TR-SB1'), 'عربية عميل تاني مش ظاهرة', tr.map((x) => x.truck));

  // ٢) الموظف بيسأل بالبارتي
  r = await call('GET', '/api/docscore/client?party=' + PA, TS); j = J(r);
  ok(r.status === 200 && ((j.trucks || []).length === 1), 'الموظف يشوف نسبة عربية العميل بالبارتي', r.status);

  // ٣) الواجهة بتنادي الراوت (كان موجود ومحدش بيناديه)
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/api\('docscore\/client'\)/.test(app), 'شاشة النقلة عند العميل بتنادي docscore/client');
  ok(/نسبة توثيق العربية/.test(app) && /data-ds/.test(app), 'الشاشة بتعرض النسبة والنواقص');
  ok(/PORTAL\.docscore/.test(app), 'النداء بيتعمل مرة واحدة ومتخزن');

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
