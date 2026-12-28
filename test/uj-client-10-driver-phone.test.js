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

  // القاعدة الثابتة (محمد، ٢٨ ديسمبر ٢٨٢٠١٦٣٤١ — عبر main): رقم السواق مش بيظهر للعميل في أي رد.
  // مش «null» بس — المفتاح نفسه مايكونش موجود، ولا الرقم يتسرّب في أي حتة من الرد.
  // ده بديل الفحص القديم اللي كان بيتوقع ظهور الرقم بعد قبول السواق.
  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const rawText = async (tok) => (await call('GET', '/api/portal/home', tok)).body || '';

  // ١) السواق لسه ما قبلش
  let s = await shipOf(T1);
  ok(!!s, 'النقلة ظاهرة في بوابة العميل', s && Object.keys(s).length);
  ok(!has(s, 'driver_phone'), 'قبل قبول السواق: مفيش مفتاح driver_phone خالص', s && s.driver_phone);
  ok(s && s.driver_contact_open === false, 'قبل القبول: التواصل مقفول', s && s.driver_contact_open);
  ok(s && s.driver_phone_available === false, 'ومفيش أي علامة إن الكشف متاح (false دايمًا)', s && s.driver_phone_available);

  // ٢) السواق قبل → لسه مش بيظهر، ولا حتى لصاحب صلاحية driver_phone
  D.db.prepare("UPDATE operations SET driver_ok='نعم' WHERE code='OP-DP1'").run(); D.bump();
  s = await shipOf(T1);
  ok(!has(s, 'driver_phone'), 'بعد قبول السواق: الرقم لسه مش موجود (القاعدة: مش بيظهر للعميل)', s && s.driver_phone);
  ok(s && s.driver_phone_available === false, 'ولا علامة «متاح» بعد القبول', s && s.driver_phone_available);
  const t1 = await rawText(T1);
  ok(t1.indexOf(PHONE) < 0, 'بعد القبول: رقم السواق مش موجود في أي حتة من رد العميل', t1.length);

  // ٣) عميل بلا صلاحية driver_phone → نفس النتيجة
  s = await shipOf(T2);
  ok(!has(s, 'driver_phone'), 'بلا صلاحية: مفيش مفتاح driver_phone', s && s.driver_phone);

  // ٤) النقلة خلصت
  D.db.prepare("UPDATE operations SET status='تم التسليم' WHERE code='OP-DP1'").run(); D.bump();
  s = await shipOf(T1);
  ok(!has(s, 'driver_phone'), 'بعد التسليم: لسه مش موجود', s && s.driver_phone);
  ok(s && s.driver_contact_open === false, 'وبعد التسليم: التواصل مقفول', s && s.driver_contact_open);
  const t2 = await rawText(T1);
  ok(t2.indexOf(PHONE) < 0, 'بعد التسليم: رقم السواق مش في أي حتة من الرد', t2.length);

  // ٥) اتلغت
  D.db.prepare("UPDATE operations SET status='ملغاة' WHERE code='OP-DP1'").run(); D.bump();
  s = await shipOf(T1);
  ok(!has(s, 'driver_phone'), 'ملغاة: لسه مش موجود', s && s.driver_phone);
  const t3 = await rawText(T1);
  ok(t3.indexOf(PHONE) < 0, 'ملغاة: رقم السواق مش في أي حتة من الرد', t3.length);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
