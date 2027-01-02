'use strict';
// ============================================================================
// STAGE-3-OFFICE-UNWRITABLE (٥٢) — تحقق: المرحلة ٣ بقت قابلة للتسجيل من المكتب
// ----------------------------------------------------------------------------
// البند: «POST /api/op-stages لمرحلة ٣ بيرد ٤٠٠ «مرحلة غير صالحة»».
// الإصلاح موجود في الفرع من `b382308cf` (TRIP-LIFECYCLE-BATCH): ٣ و١٤ دخلوا
// OFFICE_STAGES بشرط حقيقي في officeStageGate — موافقة العميل على العربية، أو
// سبب مكتوب (٥ حروف على الأقل) يتسجل في التدقيق.
//
// التيست ده مش إصلاح — **إثبات على المسار الحقيقي** إن البند اتقفل:
//  ١) مرحلة ٣ من المكتب بسبب مكتوب ⇒ ٢٠٠ والحدث اتسجل.
//  ٢) مرحلة ٣ من غير موافقة عميل ومن غير سبب ⇒ ٤٠٠، والرسالة **شرط حقيقي**
//     («تحتاج موافقة العميل على العربية، أو سبب مكتوب») مش «مرحلة غير صالحة».
//  ٣) مرحلة ٣ بعد موافقة العميل ⇒ ٢٠٠ من غير سبب.
// الضابط السالب: الإصلاح أقدم من التيست، فاتعمل بمحاكاة صريحة — شيل «٣» من
// OFFICE_STAGES (السطر اللي كان ناقص) وشغّل التيست: 2 نجح · 5 فشل، وكله رد
// «مرحلة غير صالحة». رجّع السطر ⇒ 7/0. يعني التيست بيمسك العَرَض القديم فعلًا.
//   node test/STAGE-3-OFFICE.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-stg3-'));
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
const today = new Date().toISOString().slice(0, 10);

(async () => {
  const U = Number(ins('users', { username: 'ops_stg3', name: 'موظف تشغيل', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'ops3@x.co', phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-stg3-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  ins('parties', { code: 'P-ST3', name: 'عميل المرحلة', type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  const mk = (code, clientOk) => ins('operations', { code, client: 'P-ST3', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: clientOk, start_date: today, created_at: new Date().toISOString(), client_price: 10000, is_test: 0 });
  mk('OP-ST3A', ''); mk('OP-ST3B', ''); mk('OP-ST3C', 'موافق');
  const evOf = (code) => D.db.prepare('SELECT stage FROM op_stage_events WHERE op=? AND stage=3 AND void=0').get(code);

  // ١) بسبب مكتوب
  const r1 = await call('POST', '/api/op-stages', tok, { code: 'OP-ST3A', stage: 3, reason: 'العميل وافق على العربية في مكالمة مسجّلة' });
  ok(r1.status === 200, '١) مرحلة ٣ من المكتب بسبب مكتوب ⇒ ٢٠٠ (كانت ٤٠٠ «مرحلة غير صالحة»)', { status: r1.status, body: r1.body.slice(0, 200) });
  ok(!!evOf('OP-ST3A'), '١-ب) الحدث اتسجل على النقلة');

  // ٢) من غير موافقة ومن غير سبب ⇒ شرط حقيقي مش «مرحلة غير صالحة»
  const r2 = await call('POST', '/api/op-stages', tok, { code: 'OP-ST3B', stage: 3 });
  const e2 = String((J(r2) || {}).error || '');
  ok(r2.status === 400, '٢) من غير موافقة ولا سبب ⇒ ٤٠٠', { status: r2.status, e2 });
  ok(/موافقة العميل/.test(e2) && /سبب مكتوب/.test(e2), '٢-ب) الرسالة شرط حقيقي (موافقة العميل أو سبب مكتوب)', e2);
  ok(!/مرحلة غير صالحة/.test(e2), '٢-ج) ومفيش «مرحلة غير صالحة» — عَرَض البند القديم راح', e2);
  ok(!evOf('OP-ST3B'), '٢-د) والحدث ما اتسجلش');

  // ٣) بعد موافقة العميل: من غير سبب
  const r3 = await call('POST', '/api/op-stages', tok, { code: 'OP-ST3C', stage: 3 });
  ok(r3.status === 200 && !!evOf('OP-ST3C'), '٣) بعد موافقة العميل ⇒ ٢٠٠ من غير سبب', { status: r3.status, body: r3.body.slice(0, 160) });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
