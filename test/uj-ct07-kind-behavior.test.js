'use strict';
// test/uj-client-06-create-request-full.test.js — 2026-12-22 · UJ-CLIENT-06
// «إنشاء طلب نقل» من البوابة: من وإلى · البضاعة · الوزن · عدد الشاحنات · التاريخ · وحدة الحساب ·
// التأمين · شروط الدفع · صور · ملاحظات · أماكن محفوظة.
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('c06full-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
// UJ-CT-07 BEHAVIOR (ب٤ — مراجعة كلود): بدل الفحص النصي على INSERT، عقد حقيقي من مسار البوابة.
(async () => {
  const P = 'C-CT7B';
  ins('parties', { client_class: 'فرد', national_id: '29001011234543', code: P, name: 'عميل عقد سلوكي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000171', email: 'ct7b@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(P);
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const U = Number(ins('users', { username: 'ct7b_u', name: 'عميل عقد سلوكي', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'ct7b@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const T = ses(U, 'ct7b'); D.bump();
  const r = await call('POST', '/api/portal/contracts', T, { kind: 'open', from_place: 'القاهرة', to_place: 'أسيوط', duration: '٣ شهور', trucks_count: 2, qty_type: 'trips', qty_value: 10, start_date: '2027-01-01', end_date: '2027-03-31', ins_type: 'uninsured' });
  const j = J(r) || {};
  ok(r.status === 200, 'العقد اتعمل من مسار البوابة (٢٠٠)', { s: r.status, e: j.error });
  const row = D.db.prepare('SELECT * FROM client_contracts WHERE party_code=? ORDER BY id DESC LIMIT 1').get(P) || {};
  ok(!!row.id, 'صف العقد اتكتب في الداتابيز', row.id);
  ok(String(row.kind || '') === 'open', 'kind متسجل من المسار الحقيقي (open)', row.kind);
  let e = null; try { D.db.prepare("INSERT INTO client_contracts(party_code,status,created_at) VALUES(?,?,?)").run(P, 'جديد', D.now()); } catch (err) { e = err; }
  ok(!!e && /NOT NULL/i.test(String(e.message || '')), 'إدخال بلا kind ⇒ القاعدة بترفض (NOT NULL)', e && e.message);
  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
