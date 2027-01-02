'use strict';
// ============================================================================
// OPS-EMP-UNASSIGNED — «موظف الأوبريشن مش بيتحفظ»
// ----------------------------------------------------------------------------
// شاشة اعتماد النقلة بتبعت { ops_emp } (public/app.js)، وapprove.js كان بيحفظه
// للعربيات بس (`e === 'trucks'`) ⇒ operations.ops_emp يفضل فاضي ⇒ compute.js
// بيرجّع ops_emp_name = «غير مسندة» لكل نقلة، وشاشة التحصيل بتطبع «—».
//
// اللي التيست بيثبته (سيرفر حقيقي، مسار الاعتماد الحقيقي POST /api/approvals/...):
//  ١) اعتماد نقلة بـops_emp لموظف أوبريشن ⇒ العمود اتكتب على النقلة.
//  ٢) computeAll بيرجّع اسم الموظف (مش «غير مسندة»).
//  ٣) موظف بدور تاني (سيلز) ⇒ ٤٠٠ «موظف الأوبريشن غير صحيح» — نفس تحقق العربيات.
//  ٤) الاعتماد من غير ops_emp ما بيكسرش حاجة (السلوك القديم).
//   node test/OPS-EMP-UNASSIGNED.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-opsemp-'));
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
const sess = (username, role, extra) => {
  const U = Number(ins('users', Object.assign({ username, name: username, role, salt: 's', hash: 'h', active: 1, must_change: 0, email: username + '@x.co', phone_verified: 1 }, extra || {})).lastInsertRowid);
  const tok = 'tok-' + username + '-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  return tok;
};

(async () => {
  const OPSU = sess('ops_emp_admin', 'admin');
  const OPSMGR = sess('ops_emp_ops', 'operations');
  ins('parties', { code: 'P-OE', name: 'عميل الموظف', type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('employees', { code: 'EMP-OPS-1', name: 'موظف أوبريشن أول', role: 'أوبريشن', status: 'نشط', is_test: 0 });
  ins('employees', { code: 'EMP-SLS-1', name: 'موظف سيلز', role: 'سيلز', status: 'نشط', is_test: 0 });
  const mk = (code) => ins('operations', { code, client: 'P-OE', status: 'جاري التنفيذ', approval: 'بانتظار', start_date: today, created_at: new Date().toISOString(), client_price: 10000, is_test: 0 });
  mk('OP-OE1'); mk('OP-OE2'); mk('OP-OE3');
  const K = require('../compute');

  // ١) الاعتماد بـops_emp لموظف أوبريشن
  const r1 = await call('POST', '/api/approvals/operations/OP-OE1/approve', OPSU, { ops_emp: 'EMP-OPS-1' });
  const row1 = D.db.prepare('SELECT approval, ops_emp FROM operations WHERE code=?').get('OP-OE1');
  ok(r1.status === 200, '١) اعتماد النقلة بـops_emp ⇒ ٢٠٠', { status: r1.status, body: r1.body.slice(0, 200) });
  ok(String(row1.ops_emp || '') === 'EMP-OPS-1', '١-ب) العمود اتكتب على النقلة (كان بيفضل فاضي)', row1);

  // ٢) computeAll بيطلّع الاسم
  try { D.bump(); } catch (e) {}
  const cc = K.computeAll();
  const o1 = cc.maps.ops.get('OP-OE1') || {};
  ok(String(o1.ops_emp_name || '') === 'موظف أوبريشن أول', '٢) computeAll بيرجّع اسم الموظف (مش «غير مسندة»)', o1.ops_emp_name);

  // ٣) موظف بدور تاني ⇒ مرفوض
  const r3 = await call('POST', '/api/approvals/operations/OP-OE2/approve', OPSU, { ops_emp: 'EMP-SLS-1' });
  const row3 = D.db.prepare('SELECT approval, ops_emp FROM operations WHERE code=?').get('OP-OE2');
  ok(r3.status === 400 && /موظف الأوبريشن غير صحيح/.test(String((J(r3) || {}).error || '')), '٣) موظف بدور تاني ⇒ ٤٠٠ بالسبب', { status: r3.status, err: (J(r3) || {}).error });
  ok(!row3.ops_emp && String(row3.approval || '') !== 'معتمد', '٣-ب) والنقلة ما اتعتمدتش ولا اتكتب عليها الموظف الغلط', row3);

  // ٤) من غير ops_emp: الاعتماد بيمشي زي الأول
  const r4 = await call('POST', '/api/approvals/operations/OP-OE3/approve', OPSU, {});
  ok(r4.status === 200, '٤) اعتماد من غير ops_emp ما بيكسرش حاجة', { status: r4.status, body: r4.body.slice(0, 160) });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
