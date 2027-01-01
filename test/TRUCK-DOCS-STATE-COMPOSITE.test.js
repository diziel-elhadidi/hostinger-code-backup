'use strict';
// ============================================================================
// TRUCK-DOCS-STATE-COMPOSITE — «ساري» و«بمستند» حقيقتين مختلفتين
// قرار محمد ١ يناير ٢٠٢٧: الحالة مركّبة (ساري — بمستند / ساري — بدون مستند / منتهي)، ومفيش قفل
// على النقلات بسببها — التحذير يظهر والقرار للأوبريشن.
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
  const U = Number(ins('users', { username: 'tk_admin', name: 'أدمن أسطول', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'tk@x.co' }).lastInsertRowid);
  const tok = 'tok-tk-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  const p2 = (n) => String(n).padStart(2, '0');
  const d = new Date(); const fut = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate() + 30);
  const past = '2020-01-01';
  // ١) ساري بمستند: تاريخين سليمين + مستند تأمين معتمد
  ins('trucks', { code: 'TK-OK', head_plate: 'TK-OK', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', head_exp: fut, insurance_exp: fut, is_test: 0 });
  ins('attachments', { entity: 'trucks', ref_code: 'TK-OK', kind: 'التأمين', name: 'ins.pdf', mime: 'application/pdf', size: 1, stored: 'test/ins.pdf', review: 'معتمد', created_at: new Date().toISOString() });
  // ٢) ساري بدون مستند: تاريخين سليمين ومفيش مستند
  ins('trucks', { code: 'TK-NODOC', head_plate: 'TK-NODOC', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', head_exp: fut, insurance_exp: fut, is_test: 0 });
  // ٣) منتهي: تاريخ فات
  ins('trucks', { code: 'TK-EXP', head_plate: 'TK-EXP', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', head_exp: past, insurance_exp: past, is_test: 0 });
  D.bump();

  const r = await call('GET', '/api/trucks', tok, null);
  const j = J(r); const rows = Array.isArray(j) ? j : ((j && j.rows) || []);
  const g = (c) => rows.find((x) => x.code === c) || {};
  ok(r.status === 200 && rows.length >= 3, '١) قايمة الشاحنات اتقرأت', { s: r.status, n: rows.length });
  ok(g('TK-OK').docs_state === 'ساري — بمستند', '١) ساري + مستند معتمد ⇒ «ساري — بمستند»', g('TK-OK').docs_state);
  ok(g('TK-NODOC').docs_state === 'ساري — بدون مستند' && g('TK-NODOC').docs_state_warn === true, '٢) ساري بدون مستند ⇒ تحذير مش «ساري» عادي', { st: g('TK-NODOC').docs_state, warn: g('TK-NODOC').docs_state_warn });
  ok(g('TK-EXP').docs_state === 'منتهي', '٣) تاريخ فات ⇒ «منتهي»', g('TK-EXP').docs_state);

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
