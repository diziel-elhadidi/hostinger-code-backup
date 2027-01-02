'use strict';
// ============================================================================
// UI-018-AGENT-SEARCH-SQL — بحث الوكيل: مفيش كسر SQL ومفيش مطابقة كاذبة من % و_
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
  ins('parties', { code: 'P-AG', name: 'طرف الوكيل', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('agents', { code: 'BR-900', name: 'وكيل البحث', own_party: 'P-AG', status: 'نشط', approval: 'معتمد', reg_fee: 500, trip_pct: 2, is_test: 0 });
  const U = Number(ins('users', { username: 'ag_s', name: 'وكيل بحث', role: 'agent', party: 'BR-900', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'ags@x.co' }).lastInsertRowid);
  const tok = 'tok-ags-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  ins('drivers', { code: 'DR-9001', name: 'أحمد فتحي', agent: 'BR-900', status: 'نشط', is_test: 0 });
  ins('drivers', { code: 'DR-9002', name: 'محمد سيد', agent: 'BR-900', status: 'نشط', is_test: 0 });
  ins('drivers', { code: 'DR-9003', name: 'سامي علي', agent: 'BR-900', status: 'نشط', is_test: 0 });
  D.bump();
  const S = async (q) => { const r = await call('GET', '/api/agent/search?q=' + encodeURIComponent(q), tok, null); return { s: r.status, j: J(r) || {}, body: String(r.body || '') }; };

  const a = await S('أحمد');
  ok(a.s === 200, '١) بحث عادي ⇒ ٢٠٠', { s: a.s, e: a.j.error });
  const names = ((a.j.drivers) || []).map((d) => d.name);
  ok(names.length === 1 && names[0] === 'أحمد فتحي', '١) بيرجّع المطابق بس', names);

  const b = await S('%');
  const n2 = ((b.j.drivers) || []).length;
  ok(b.s === 200 && n2 === 0, '٢) البحث بـ«%» مش بيرجّع الكل (الهروب شغال)', { s: b.s, n: n2 });

  const c = await S("'");
  ok(c.s === 200, '٣) علامة اقتباس مفردة مش بتكسر SQL', { s: c.s, e: c.j.error });

  const d = await S('_');
  const n4 = ((d.j.drivers) || []).length;
  ok(d.s === 200 && n4 === 0, '٤) «_» مش بتطابق حرف واحد عشوائي', { s: d.s, n: n4 });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
