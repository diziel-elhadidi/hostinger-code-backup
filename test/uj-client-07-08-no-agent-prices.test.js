'use strict';
// test/uj-client-07-08-no-agent-prices.test.js — 2026-12-22 · UJ-CLIENT-07 + UJ-CLIENT-08
// العميل مايشوفش أسعار وكلاء ولا هوامش ديزل ولا هوية موردين — في الطلب ولا النقلة ولا الرئيسية.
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
const BANNED = ['supplier_price', 's_rate', 's_overnight', 's_det', 's_road', 'margin', 'commission_amt', 'supplier_cost', 'cost_price'];
const SECRET = ['S-ALPHA', 'S-BETA', 'مورد ألفا', 'مورد بيتا'];

(async () => {
  const P = 'C-VIS';
  ins('parties', { code: P, name: 'عميل رؤية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000101', email: 'vis@x.co', is_test: 0 });
  ins('parties', { code: 'S-ALPHA', name: 'مورد ألفا', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000102', email: 'a@x.co', is_test: 0 });
  ins('parties', { code: 'S-BETA', name: 'مورد بيتا', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000103', email: 'b@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'vis_u', name: 'عميل رؤية', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'vis@x.co', perms: JSON.stringify({ accounts: true, offers: true }) }).lastInsertRowid);
  const T = ses(U, 'vis');
  ins('offers', { code: 'OF-VIS', client: P, status: 'تفاوض', approval: 'معتمد', market: 'نعم', trucks_needed: 2, currency: 'EGP', is_test: 0 });
  ins('supplier_quotes', { code: 'SQ-V1', offer: 'OF-VIS', supplier: 'S-ALPHA', price: 1000, client_price: 1100, commission_pct: 10, trucks: 1, status: 'تم الرد', cur: 'EGP', is_test: 0 });
  ins('supplier_quotes', { code: 'SQ-V2', offer: 'OF-VIS', supplier: 'S-BETA', price: 1300, client_price: 1430, commission_pct: 10, trucks: 1, status: 'تم الرد', cur: 'EGP', is_test: 0 });
  ins('operations', { code: 'OP-VIS', offer: 'OF-VIS', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0, c_cur: 'EGP', c_rate: 1100, commission_pct: 10, s_rate: 1000, s_cur: 'EGP' });
  D.bump();

  // ١) عرض الطلب للعميل: عروض السعر موجودة بس من غير هوية المورد أو سعر الوكيل
  let r = await call('GET', '/api/portal/requests/OF-VIS', T); let j = J(r);
  ok(r.status === 200, 'عرض الطلب للعميل = 200', r.status);
  const mk = (j && j.market) || {};
  const offs = mk.offers || [];
  ok(offs.length === 2, 'عروض الاتنين ظاهرة كعروض سعر', offs.length);
  const raw = String(r.body);
  ok(!BANNED.some((k) => raw.includes(k)), 'مفيش أي حقل سعر مورد أو هامش في رد الطلب', BANNED.filter((k) => raw.includes(k)));
  ok(!SECRET.some((k) => raw.includes(k)), 'مفيش كود ولا اسم مورد في رد الطلب', SECRET.filter((k) => raw.includes(k)));
  ok(offs.every((o) => typeof o.price === 'number'), 'كل عرض بسعر العميل', offs.map((o) => o.price));
  ok(offs.every((o) => String(o.agent || '') === 'مورد مسجل'), 'هوية المورد مخفية', offs.map((o) => o.agent));

  // ٢) تفاصيل النقلة للعميل: مفيش سعر مورد ولا هامش
  r = await call('GET', '/api/portal/shipment/OP-VIS', T); j = J(r);
  ok(r.status === 200, 'تفاصيل النقلة = 200', r.status);
  const raw2 = String(r.body);
  ok(!BANNED.some((k) => raw2.includes(k)), 'مفيش سعر مورد أو هامش في تفاصيل النقلة', BANNED.filter((k) => raw2.includes(k)));
  ok(!SECRET.some((k) => raw2.includes(k)), 'مفيش اسم مورد في تفاصيل النقلة', SECRET.filter((k) => raw2.includes(k)));

  // ٣) الرئيسية: مفيش أي تسريب
  r = await call('GET', '/api/portal/home', T);
  const raw3 = String(r.body);
  ok(!BANNED.some((k) => raw3.includes(k)), 'مفيش سعر مورد أو هامش في الرئيسية', BANNED.filter((k) => raw3.includes(k)));
  ok(!SECRET.some((k) => raw3.includes(k)), 'مفيش اسم مورد في الرئيسية', SECRET.filter((k) => raw3.includes(k)));

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
