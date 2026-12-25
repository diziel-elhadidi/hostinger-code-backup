'use strict';
// test/uj-client-10-driver-phone.test.js — 2026-12-22 · UJ-CLIENT-10
// رقم السائق: مايتكشفش قبل قبوله، ويتشال تلقائيًا لما النقلة تخلص أو تتلغي، ومحتاج صلاحية driver_phone.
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
const PHONE = '01000000099';

(async () => {
  const PA = 'C-DP1', PO = 'S-DPOWN';
  ins('parties', { code: PA, name: 'عميل تليفون', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000071', email: 'dp@x.co', is_test: 0 });
  ins('parties', { code: PO, name: 'مالك العربية', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000000072', email: 'dpo@x.co', is_test: 0 });
  const U1 = Number(ins('users', { username: 'dp_ok', name: 'عميل بصلاحية', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'dp@x.co', perms: JSON.stringify({ driver_phone: true, accounts: true }) }).lastInsertRowid);
  const U2 = Number(ins('users', { username: 'dp_no', name: 'عميل بلا صلاحية', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'dp2@x.co', perms: JSON.stringify({ driver_phone: false, accounts: true }) }).lastInsertRowid);
  const T1 = ses(U1, 'dp1'), T2 = ses(U2, 'dp2');
  ins('drivers', { code: 'DRV-DP1', name: 'سواق تجربة', phone: PHONE, status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'TR-DP1', head_plate: 'DP-111', plate: 'DP-111', status: 'نشط', owner1: PO, is_test: 0 });
  ins('offers', { code: 'OF-DP1', client: PA, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-DP1', offer: 'OF-DP1', truck: 'TR-DP1', driver: 'DRV-DP1', driver_ok: '', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 });

  const shipOf = async (tok) => {
    const r = await call('GET', '/api/portal/home', tok); const j = J(r);
    const list = (j && (j.shipments || (j.home && j.home.shipments))) || [];
    return list.find((s) => s.code === 'OP-DP1') || null;
  };

  // ١) السواق لسه ما قبلش → الرقم null
  let s = await shipOf(T1);
  ok(!!s, 'النقلة ظاهرة في بوابة العميل', s && Object.keys(s).length);
  ok(s && s.driver_phone === null, 'قبل قبول السواق: الرقم null', s && s.driver_phone);
  ok(s && s.driver_contact_open === false, 'قبل القبول: التواصل مقفول', s && s.driver_contact_open);

  // ٢) قرار محمد ٧:١٢م (٢٥ ديسمبر ٢٠٢٦ · WB-03): تليفون السواق مايظهرش للعميل خالص — الجزء ده
  //    من UJ-CLIENT-10 ملغي بقرار، والتواصل من المحادثة جوه النظام بس.
  D.db.prepare("UPDATE operations SET driver_ok='نعم' WHERE code='OP-DP1'").run(); D.bump();
  s = await shipOf(T1);
  ok(s && s.driver_phone === null, 'قرار ٧:١٢م: الرقم مايظهرش للعميل حتى بعد القبول', s && s.driver_phone);
  ok(s && s.driver_phone_available === false, 'ومفيش علامة إن الرقم متاح', s && s.driver_phone_available);
  ok(s && s.driver_contact_open === true, 'التواصل مفتوح — من المحادثة جوه النظام', s && s.driver_contact_open);

  // ٣) عميل بلا صلاحية driver_phone → null حتى بعد القبول
  s = await shipOf(T2);
  ok(s && s.driver_phone === null, 'بلا صلاحية: الرقم null حتى بعد القبول', s && s.driver_phone);
  ok(s && s.driver_phone_available === false, 'ومش معلَّم متاح', s && s.driver_phone_available);

  // ٤) النقلة خلصت → الرقم بيتشال تلقائيًا
  D.db.prepare("UPDATE operations SET status='تم التسليم' WHERE code='OP-DP1'").run(); D.bump();
  s = await shipOf(T1);
  ok(s && s.driver_phone === null, 'بعد التسليم: الرقم اتشال تلقائيًا', s && s.driver_phone);
  ok(s && s.driver_contact_open === false, 'وبعد التسليم: التواصل مقفول', s && s.driver_contact_open);

  // ٥) اتلغت → null
  D.db.prepare("UPDATE operations SET status='ملغاة' WHERE code='OP-DP1'").run(); D.bump();
  s = await shipOf(T1);
  ok(s && s.driver_phone === null, 'ملغاة: الرقم null', s && s.driver_phone);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
