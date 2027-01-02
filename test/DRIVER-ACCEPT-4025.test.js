'use strict';
// ============================================================================
// DRIVER-ACCEPT-BODY-ONLY-OK (٤٠٢٥) — POST /api/driver/accept
// ----------------------------------------------------------------------------
// التطبيق بينادي POST /api/driver/accept وكود الرحلة في الـbody. السيرفر كان عنده
// /api/driver/ops/<code>/accept بس، فكل ضغطة «قبول» من التطبيق كانت ٤٠٤ — والقبول
// نفسه سليم في opsaccept.decideDriver.
//
// اللي التيست بيثبته (سيرفر حقيقي):
//  ١) POST /api/driver/accept بالكود في الـbody ⇒ ٢٠٠ والقبول اتسجل.
//  ٢) من غير كود ⇒ ٤٠٠ برسالة تقول الكود ناقص (مش ٤٠٤ صامت).
//  ٣) نقلة مش على السواق ده ⇒ ٤٠٣ «هذه الرحلة ليست عليك» (مش ٢٠٠ ومش ٥٠٠).
//  ٤) المسار القديم /api/driver/ops/<code>/accept شغال زي ما هو.
//  ٥) الرفض من غير سبب ⇒ ٤٠٠ (نفس قواعد decideDriver، مش قواعد مخففة).
//   node test/DRIVER-ACCEPT-4025.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-drvacc-'));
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
const sess = (username, role, party) => {
  const U = Number(ins('users', { username, name: username, role, party, salt: 's', hash: 'h', active: 1, must_change: 0, email: username + '@x.co', phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-' + username + '-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  return tok;
};
const today = new Date().toISOString().slice(0, 10);

(async () => {
  ins('parties', { code: 'P-AC', name: 'عميل القبول', type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-AC', name: 'سواق القبول', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-AC2', name: 'سواق تاني', status: 'نشط', approval: 'معتمد', is_test: 0 });
  // العربية لازم تكون طرف تالت (عليها مالك/مورد) عشان القبول يبقى «مستني السواق»؛
  // عربية الشركة بتتقبل لوحدها (opsaccept.stateOf: !isThirdParty ⇒ accepted) ومش موضوع البند.
  ins('trucks', { code: 'TK-AC', head_plate: 'TK-AC', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', supplier: 'DR-AC2', is_test: 0 });
  // القبول بيبدأ من pending_driver: المالك وافق، والسواق لسه
  ins('operations', { code: 'OP-AC1', client: 'P-AC', driver: 'DR-AC', truck: 'TK-AC', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'نعم', owner_ok: 'نعم', driver_ok: 'بانتظار', start_date: today, created_at: new Date().toISOString(), is_test: 0 });
  ins('operations', { code: 'OP-AC2', client: 'P-AC', driver: 'DR-AC2', truck: 'TK-AC', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'نعم', owner_ok: 'نعم', driver_ok: 'بانتظار', start_date: today, created_at: new Date().toISOString(), is_test: 0 });
  const tok = sess('dr_ac', 'driver', 'DR-AC');
  const driverOk = () => String((D.db.prepare('SELECT driver_ok FROM operations WHERE code=?').get('OP-AC1') || {}).driver_ok || '');

  // ١) الكود في الـbody — المسار اللي التطبيق بينادي عليه
  const r1 = await call('POST', '/api/driver/accept', tok, { code: 'OP-AC1', ok: true });
  ok(r1.status === 200, '١) POST /api/driver/accept بالكود في الـbody ⇒ ٢٠٠', { status: r1.status, body: r1.body.slice(0, 200) });
  ok(driverOk() === 'نعم', '١-ب) القبول اتسجل فعلًا على النقلة (driver_ok = نعم)', driverOk());

  // ٢) من غير كود
  const r2 = await call('POST', '/api/driver/accept', tok, { ok: true });
  ok(r2.status === 400, '٢) من غير كود ⇒ ٤٠٠ (مش ٤٠٤ صامت ولا ٥٠٠)', { status: r2.status, body: r2.body.slice(0, 160) });
  ok(/كود الرحلة/.test(String((J(r2) || {}).error || '')), '٢-ب) الرسالة بتقول إن كود الرحلة ناقص', (J(r2) || {}).error);

  // ٣) نقلة مش على السواق ده
  const r3 = await call('POST', '/api/driver/accept', tok, { code: 'OP-AC2', ok: true });
  ok(r3.status === 403, '٣) نقلة سواق تاني ⇒ ٤٠٣', { status: r3.status, body: r3.body.slice(0, 160) });

  // ٤) المسار القديم زي ما هو
  const r4 = await call('POST', '/api/driver/ops/OP-AC2/accept', tok, { ok: true });
  ok(r4.status === 403, '٤) المسار القديم موجود وبيرفض نفس الرفض (٤٠٣ — مش ٤٠٤)', { status: r4.status });

  // ٥) الرفض من غير سبب — نفس قواعد decideDriver
  D.db.prepare("UPDATE operations SET driver_ok='بانتظار' WHERE code='OP-AC1'").run();
  const r5 = await call('POST', '/api/driver/accept', tok, { code: 'OP-AC1', ok: false });
  ok(r5.status === 400, '٥) رفض من غير سبب ⇒ ٤٠٠ (نفس قواعد decideDriver)', { status: r5.status, body: r5.body.slice(0, 160) });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
