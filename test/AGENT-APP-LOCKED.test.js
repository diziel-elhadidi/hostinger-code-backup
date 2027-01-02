'use strict';
// ============================================================================
// AGENT-APP-LOCKED — حساب وكيل لازم يفتح /api/agent/home
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-detdecl-'));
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
const row = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(code);
const K = require('../compute');

(async () => {
  const mk = (n, role, party, agentCode, ownParty, userId) => {
    ins('parties', { code: 'P-' + n, name: 'طرف ' + n, type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
    ins('agents', { code: agentCode, name: 'وكيل ' + n, own_party: ownParty, status: 'نشط', approval: 'معتمد', reg_fee: 500, trip_pct: 2, user_id: userId, is_test: 0 });
    const U = Number(ins('users', { username: 'ag_' + n, name: 'وكيل ' + n, role: role, party: party, salt: 's', hash: 'h', active: 1, must_change: 0, email: 'ag' + n + '@x.co' }).lastInsertRowid);
    return U;
  };
  // (أ) role=agent والـparty = كود الوكيل
  const uA = mk('a', 'agent', 'BR-001', 'BR-001', 'P-a', null);
  // (ب) role=agent والـparty = طرف الوكيل (own_party)
  const uB = mk('b', 'agent', 'P-b', 'BR-002', 'P-b', null);
  // (ج) role=portal والطرف مربوط بسجل وكيل عن طريق user_id
  ins('parties', { code: 'P-c', name: 'طرف c', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
  const uC = Number(ins('users', { username: 'ag_c', name: 'وكيل c', role: 'portal', party: '', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'agc@x.co' }).lastInsertRowid);
  ins('agents', { code: 'BR-003', name: 'وكيل c', own_party: 'P-c', status: 'نشط', approval: 'معتمد', reg_fee: 500, trip_pct: 2, user_id: uC, is_test: 0 });
  // (هـ) طرف نوعه «وكيل» ومفيش سجل في agents — الشكل المرجّح لحساب BR-001 على التيست
  ins('parties', { code: 'P-e', name: 'وكيل بلا سجل', type: 'وكيل', status: 'نشط', approval: 'معتمد', is_test: 0 });
  const uE = Number(ins('users', { username: 'ag_e', name: 'وكيل هـ', role: 'portal', party: 'P-e', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'age@x.co' }).lastInsertRowid);
  // عميل عادي (ضابط سالب)
  ins('parties', { code: 'P-z', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  const uZ = Number(ins('users', { username: 'ag_z', name: 'عميل', role: 'portal', party: 'P-z', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'agz@x.co' }).lastInsertRowid);
  D.bump();
  const sess = (uid, tag) => { const t = 'tok-ag-' + tag + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: t, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return t; };
  const tA = sess(uA, 'a'), tB = sess(uB, 'b'), tC = sess(uC, 'c'), tZ = sess(uZ, 'z'), tE = sess(uE, 'e');
  D.bump();
  const call1 = async (t) => { const r = await call('GET', '/api/agent/home', t, null); return { s: r.status, e: String((J(r) || {}).error || '') }; };
  const A = await call1(tA), B = await call1(tB), C = await call1(tC), Z = await call1(tZ), E = await call1(tE);
  ok(A.s === 200, 'أ) role=agent · party=كود الوكيل ⇒ ٢٠٠', A);
  ok(B.s === 200, 'ب) role=agent · party=طرف الوكيل ⇒ ٢٠٠', B);
  ok(C.s === 200, 'ج) role=portal · مربوط بسجل الوكيل بـuser_id (بدون party) ⇒ ٢٠٠', C);
  ok(Z.s === 403, 'د) عميل عادي ⇒ ٤٠٣ (الضابط السالب)', Z);
  ok(E.s === 403 && /تطبيق الوكيل/.test(E.e) && /كلّم|الدعم|مسؤول الحساب/.test(E.e), 'هـ) طرف نوعه وكيل بلا سجل ⇒ ٤٠٣ برسالة صريحة (اسم الصلاحية + جهة التواصل) مش خطأ شبكة', E);

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
