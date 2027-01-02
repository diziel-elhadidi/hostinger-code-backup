'use strict';
// ============================================================================
// STAGE-286-MISLEADING-MESSAGE (٢ يناير ٢٠٢٧)
// ----------------------------------------------------------------------------
// stages.js:302 (رقم السطر قبل التعديل) كان بيرمي:
//   «الرحلة تحدّثت من مكان آخر. حدّث الصفحة.»
// وده تشخيص غلط: مفيش تحديث متزامن من مكان تاني — الحالة (operations.status) مش
// متزامنة مع المرحلة اللي السواق بيسجّلها. السواق بيعمل refresh للأبد ومفيش حاجة
// بتتغيّر، ومش عارف إن المشكلة إن الحالة محتاجة تكون حاجة معينة.
//
// اللي التيست بيثبته (سيرفر حقيقي، مسار السواق POST /api/driver/stage):
//  ١) المرحلة ١٠ («تحرك للتسليم») على نقلة حالتها «جاري التنفيذ» ⇒ ٤٠٠.
//  ٢) الرسالة بتسمّي المرحلة، والحالة المطلوبة، والحالة الفعلية.
//  ٣) ومفيش فيها «حدّث الصفحة» ولا «من مكان آخر» (التشخيص المضلّل).
//   node test/STAGE-286-MESSAGE.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-stg286-'));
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
  ins('parties', { code: 'P-S86', name: 'عميل الرسالة', type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-S86', name: 'سواق الرسالة', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'TK-S86', head_plate: 'TK-S86', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
  // الحالة «جاري التنفيذ» — والمرحلة ١٠ محتاجة «تم التحميل»
  ins('operations', { code: 'OP-S86', client: 'P-S86', driver: 'DR-S86', truck: 'TK-S86', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'موافق', owner_ok: 'نعم', driver_ok: 'نعم', start_date: today, created_at: new Date().toISOString(), is_test: 0 });
  const U = Number(ins('users', { username: 'dr_s86', name: 'سواق الرسالة', role: 'driver', party: 'DR-S86', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'drs86@x.co', phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-s86-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });

  const r = await call('POST', '/api/driver/stage', tok, { stage: 10, event_at: new Date().toISOString() });
  const msg = String((J(r) || {}).error || '');
  ok(r.status === 400, '١) تسجيل «تحرك للتسليم» (١٠) على نقلة «جاري التنفيذ» ⇒ ٤٠٠', { status: r.status, msg });
  ok(msg.includes('تحرك للتسليم'), '٢-أ) الرسالة بتسمّي المرحلة اللي السواق بيحاول يسجّلها', msg);
  ok(msg.includes('تم التحميل'), '٢-ب) وبتقول الحالة المطلوبة', msg);
  ok(msg.includes('جاري التنفيذ'), '٢-ج) وبتقول الحالة الفعلية دلوقتي', msg);
  ok(!msg.includes('حدّث الصفحة') && !msg.includes('من مكان آخر'), '٣) مفيش «حدّث الصفحة» ولا «من مكان آخر» — التشخيص المضلّل راح', msg);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
