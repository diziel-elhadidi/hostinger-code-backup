'use strict';
// UJ-DEP-18 — مفاوضة العميل على السعر: العميل بيقترح سعر، والرد بيتسجل على العرض
// الكود: quotes.js:449-456 (clientCounter) · المسار: portal.js:3132 POST /api/portal/requests/<offer>/offers/<quote> {counter}
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-dep18-'));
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

(async () => {
  const now = D.now();
  ins('parties', { code: 'SP-D18', name: 'مورد مفاوضة', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000077', is_test: 0 });
  ins('parties', { code: 'CL-D18', name: 'عميل مفاوضة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  // الطلب منشور للمالكين (market = نعم) وبسعر معتمد — شرط المفاوضة في quotes.js:451
  ins('offers', { code: 'OF-D18', date: '2026-12-20', client: 'CL-D18', from_place: 'القاهرة', to_place: 'أسيوط', status: 'قيد التسعير', tons: 20, trucks_needed: 1, approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', price: 1000, market: 'نعم', is_test: 0 });
  ins('supplier_quotes', { code: 'Q-D18', offer: 'OF-D18', supplier: 'SP-D18', status: 'تم الرد', price: 1000, trucks: 1, requested_at: now, requested_by: 'ops', replied_at: now, deadline: new Date(Date.now() + 3600e3).toISOString() });
  const h = D.hashPw('pw-d18');
  const U = Number(ins('users', { username: 'd18_client', name: 'عميل مفاوضة', role: 'portal', salt: h.salt, hash: h.hash, active: 1, must_change: 0, party: 'CL-D18', email: 'd18@client.co', perms: JSON.stringify({ accounts: true, request: true, offers: true }) }).lastInsertRowid);
  const tok = 'tok-d18-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, created: Date.now(), last_seen: Date.now(), expires: Date.now() + 3600e3, expires_at: new Date(Date.now() + 3600e3).toISOString() });
  D.bump();

  // ١) العميل بيقترح سعر أقل
  const r = await call('POST', '/api/portal/requests/OF-D18/offers/Q-D18', tok, { counter: 500, note: 'غالي علينا' });
  ok(r.status === 200, '١) اقتراح سعر من العميل = ٢٠٠', { s: r.status, b: String(r.body).slice(0, 200) });
  let q = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-D18'").get() || {};
  ok(+q.client_counter === 500, '٢) الاقتراح اتسجل على العرض', q.client_counter);
  ok(!!q.counter_at, '٣) وقت الاقتراح اتسجل', q.counter_at);
  ok(q.status === 'تم الرد', '٤) حالة العرض ما اتغيّرتش بالاقتراح', q.status);

  // ٢) الأثر في السجل
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='quote_client_counter' AND code='OF-D18' ORDER BY id DESC").get() || {};
  ok(!!aud.id, '٥) في سجل تدقيق quote_client_counter', aud.id || null);
  ok(/500/.test(String(aud.detail || '')), '٦) الرقم محفوظ في السجل', String(aud.detail || '').slice(0, 120));

  // ٣) الاقتراح لازم يكون أقل من سعر العميل الحالي
  const high = await call('POST', '/api/portal/requests/OF-D18/offers/Q-D18', tok, { counter: 99999 });
  ok(high.status === 400, '٧) اقتراح أعلى من السعر الحالي = ٤٠٠', { s: high.status, b: String(high.body).slice(0, 160) });
  q = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-D18'").get() || {};
  ok(+q.client_counter === 500, '٨) الاقتراح المرفوض ماغيّرش المسجل', q.client_counter);

  // ٤) صفر أو فاضي مرفوض
  const zero = await call('POST', '/api/portal/requests/OF-D18/offers/Q-D18', tok, { counter: 0 });
  ok(zero.status === 400, '٩) اقتراح صفر = ٤٠٠', { s: zero.status });

  // ٥) الاقتراح بيظهر للمورد في صف العرض (quotes.js:381 can_agree)
  const row = D.db.prepare("SELECT client_counter FROM supplier_quotes WHERE code='Q-D18'").get() || {};
  ok(+row.client_counter > 0, '١٠) العرض بقى قابل لـ«قبول سعر العميل»', row.client_counter);

  console.log('RESULT UJ-DEP-18-CLIENT-COUNTER pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('THROW ' + (e && e.stack || e)); process.exit(1); });
