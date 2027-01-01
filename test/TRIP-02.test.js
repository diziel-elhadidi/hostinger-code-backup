'use strict';
// TRIP-02 — مراجعة الطلب: المراجعة بتحوّل الطلب لحالته التالية وبتتسجل باللي عملها
//   node test/TRIP-02.test.js
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('trip02-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';

const Module = require('node:module'); const _orig = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _orig.apply(this, arguments);
};

const D = require('../db');
const { server } = require('../server');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0; let done = false;
  const fin = (r) => { if (!done) { done = true; resolve(r); } };
  const res = { statusCode: 200, setHeader: () => { }, getHeader: () => undefined, removeHeader: () => { }, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); fin({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => { }, once: () => { }, emit: () => { } };
  try { server.emit('request', req, res); } catch (e) { fin({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const PA = 'C-TR02', CODE = 'ORD-TR02';
  ins('parties', { client_class: 'فرد', national_id: '29001011234542', code: PA, name: 'عميل المراجعة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000071', email: 'tr02@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(PA);
  ins('attachments', { entity: 'parties', ref_code: PA, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const UC = Number(ins('users', { username: 'tr02_client', name: 'عميل', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'tr02@x.co', perms: JSON.stringify({ offers: true, accounts: true }) }).lastInsertRowid);
  const TC = ses(UC, 'tr02c');
  const US = Number(ins('users', { username: 'tr02_ops', name: 'مراجع الطلب', role: 'sales', active: 1, email_verified: 1, email: 'ops02@x.co', employee: 'EMP1', password: D.hashPw('pw') }).lastInsertRowid);
  const TS = ses(US, 'tr02s');
  ins('offers', { code: CODE, client: PA, status: 'جديد', approval: 'معتمد', market: 'لا', trucks_needed: 1, date: '2027-01-10', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'رمل', tons: 25, currency: 'EGP', sales_emp: 'EMP1', is_test: 0 });
  D.bump();   // كتابة SQL مباشرة ⇒ لازم إبطال الكاش، وإلا getRow بيرجّع فاضي والراوت بيرد ٤٠٤

  const before = D.db.prepare('SELECT status FROM offers WHERE code=?').get(CODE);
  ok(before && before.status === 'جديد', '١) الطلب بيبدأ «جديد»', before && before.status);

  const rv = await call('PUT', '/api/offers/' + CODE, TS, { status: 'قيد التسعير' });
  ok(rv.status === 200 || rv.status === 201, '٢) المراجعة عدّت (الطلب اتحوّل)', { status: rv.status, body: String(rv.body).slice(0, 160) });
  const after = D.db.prepare('SELECT status FROM offers WHERE code=?').get(CODE);
  ok(after && after.status === 'قيد التسعير', '٣) الحالة اتغيّرت للحالة التالية', after && after.status);

  const aud = D.db.prepare("SELECT user, action, entity, code, at FROM audit WHERE entity='offers' AND code=? ORDER BY rowid DESC").all(CODE);
  ok(aud.length > 0, '٤) المراجعة اتسجلت في التدقيق', aud.slice(0, 2));
  ok(aud.some((a) => String(a.user) === 'tr02_ops'), '٥) والسجل فيه اسم اللي عملها', aud.map((a) => a.user));

  const cl = await call('GET', '/api/portal/requests/' + CODE, TC, null);
  const jc = J(cl);
  ok(cl.status === 200, '٦) العميل لسه شايف طلبه', { status: cl.status, body: String(cl.body).slice(0, 120) });
  const stateTxt = JSON.stringify(jc || {});
  ok(/جاري التسعير|قيد التسعير/.test(stateTxt), '٧) والعميل شايف الحالة الجديدة', stateTxt.slice(0, 200));

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('EXC ' + (e && e.stack || e)); process.exit(1); });
