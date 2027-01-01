'use strict';
// UJ-DEP-20 — تراجع الإدارة عن قبول عرض
// البند: الإدارة بترجع عن قبول عرض، والرجوع بيتسجل (سبب إجباري + أثر) ويأثر على الطلب.
// الكود: quotes.js:572-574 (act === 'reopen').
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-dep20-'));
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
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const user = (name, role) => {
  const h = D.hashPw('pw-' + name);
  const id = Number(ins('users', { username: name, name: name, role: role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-' + name + '-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: id, created: Date.now(), last_seen: Date.now(), expires: Date.now() + 3600e3, expires_at: new Date(Date.now() + 3600e3).toISOString() });
  return tok;
};

(async () => {
  const now = D.now();
  ins('parties', { code: 'SP-D20', name: 'مورد تراجع', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000066', is_test: 0 });
  ins('parties', { code: 'CL-D20', name: 'عميل تراجع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: 'OF-D20', date: '2026-12-20', client: 'CL-D20', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, trucks_needed: 1, approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', price: 1000, is_test: 0 });
  ins('supplier_quotes', { code: 'Q-D20', offer: 'OF-D20', supplier: 'SP-D20', status: 'تم الرد', price: 1000, trucks: 1, requested_at: now, requested_by: 'ops', replied_at: now, deadline: new Date(Date.now() + 3600e3).toISOString() });
  try { require('../priceapprove').approve('OF-D20', { username: 'd20_ops' }, 'اعتماد سعر التهيئة'); } catch (e) { console.log('priceapprove: ' + e.message); }
  const adminTok = user('d20_admin', 'admin');
  const opsTok = user('d20_ops2', 'operations');
  D.bump();

  // ١) قبول العرض من الإدارة
  const acc = await call('POST', '/api/quotes/Q-D20/accept', adminTok, {});
  ok(acc.status === 200, '١) قبول العرض من الإدارة = ٢٠٠', { s: acc.status, b: String(acc.body).slice(0, 160) });
  let q = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-D20'").get() || {};
  ok(q.status === 'مقبول', '٢) العرض بقى «مقبول»', q.status);
  const accNote = q.decision_note;

  // ٢) التراجع بلا سبب مرفوض
  const noNote = await call('POST', '/api/quotes/Q-D20/reopen', adminTok, {});
  ok(noNote.status === 400, '٣) تراجع بلا سبب = ٤٠٠', { s: noNote.status, b: String(noNote.body).slice(0, 120) });

  // ٣) غير الإدارة ممنوع
  const byOps = await call('POST', '/api/quotes/Q-D20/reopen', opsTok, { note: 'سبب من التشغيل' });
  ok(byOps.status === 403, '٤) التشغيل ممنوع من التراجع = ٤٠٣', { s: byOps.status, b: String(byOps.body).slice(0, 120) });

  // ٤) التراجع من الإدارة بسبب
  const re = await call('POST', '/api/quotes/Q-D20/reopen', adminTok, { note: 'السعر اتغيّر من المورد' });
  ok(re.status === 200, '٥) التراجع من الإدارة = ٢٠٠', { s: re.status, b: String(re.body).slice(0, 160) });
  q = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-D20'").get() || {};
  ok(q.status === 'تم الرد', '٦) العرض رجع «تم الرد»', q.status);
  ok(/^تراجع: /.test(String(q.decision_note || '')), '٧) السبب متسجل على العرض', q.decision_note);
  ok(q.cancel_until == null, '٨) مهلة الانسحاب اتشالت', q.cancel_until);
  ok(q.client_price == null && q.take == null, '٩) سعر العميل والكمية المأخوذة اتصفّروا', { cp: q.client_price, take: q.take });
  ok(String(q.decision_note || '') !== String(accNote || ''), '١٠) القرار القديم اتغيّر مش فضل زي ما هو', { was: accNote, now: q.decision_note });

  // ٥) الأثر في السجل
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='quote_reopen' AND code='OF-D20' ORDER BY id DESC").get() || {};
  ok(!!aud.id, '١١) في سجل تدقيق quote_reopen على الطلب', aud.id || null);
  ok(/اتغيّر/.test(String(aud.detail || '')), '١٢) سبب التراجع محفوظ في السجل', String(aud.detail || '').slice(0, 120));

  // ٦) التراجع التاني على عرض مش مقبول = ٤٠٠ (مفيش تراجع من غير قبول)
  const again = await call('POST', '/api/quotes/Q-D20/reopen', adminTok, { note: 'تاني' });
  ok(again.status === 400, '١٣) تراجع على عرض مش مقبول = ٤٠٠', { s: again.status, b: String(again.body).slice(0, 120) });

  console.log('RESULT UJ-DEP-20-REOPEN pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('THROW ' + (e && e.stack || e)); process.exit(1); });
