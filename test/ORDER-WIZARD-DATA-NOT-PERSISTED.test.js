'use strict';
// ORDER-WIZARD-DATA-NOT-PERSISTED — بيانات خطوات الويزارد (٢–٥) لازم تتحفظ على السيرفر، و/api/portal/requests/draft مايردّش ٤٠٤
//   node test/ORDER-WIZARD-DATA-NOT-PERSISTED.test.js
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('wizdraft-');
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
  const PA = 'C-WIZ1';
  ins('parties', { client_class: 'فرد', national_id: '29001011234541', code: PA, name: 'عميل الويزارد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000061', email: 'wiz@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(PA);
  ins('attachments', { entity: 'parties', ref_code: PA, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const UA = Number(ins('users', { username: 'wiz_a', name: 'عميل الويزارد', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'wiz@x.co', perms: JSON.stringify({ offers: true, accounts: true }) }).lastInsertRowid);
  const T = ses(UA, 'wiz');

  const step = { from_place: 'القاهرة', to_place: 'أسيوط', truck_type: 'تريلا فرش', cargo: 'رمل', tons: 25, calc: 'بالوزن (طن)', deliver_by: '2027-01-10', pay_terms: 'كاش', pickup_mode: 'استلام من الموقع' };
  const d1 = await call('POST', '/api/portal/requests/draft', T, step);
  const j1 = J(d1);
  ok(d1.status === 200, '١) /api/portal/requests/draft بيرد ٢٠٠ (مش ٤٠٤)', { status: d1.status, body: String(d1.body).slice(0, 160) });
  ok(!!(j1 && j1.code), '٢) المسودة ليها كود', j1);
  const code = j1 && j1.code;
  const row = code ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) : null;
  ok(!!row, '٣) المسودة اتكتبت في الداتابيز', code);
  ok(!!row && row.from_place === 'القاهرة' && row.to_place === 'أسيوط', '٤) خطوة المسار اتحفظت', row && [row.from_place, row.to_place]);
  ok(!!row && row.truck_type === 'تريلا فرش', '٥) نوع العربية اتحفظ (كان فاضي)', row && row.truck_type);
  ok(!!row && String(row.cargo) === 'رمل', '٦) البضاعة اتحفظت (كانت فاضية)', row && row.cargo);
  ok(!!row && Number(row.tons) === 25, '٧) الحمولة اتحفظت (كانت null)', row && row.tons);
  ok(!!row && String(row.deliver_by || '') === '2027-01-10', '٨) الميعاد اتحفظ', row && row.deliver_by);
  ok(!!row && !!row.pay_terms_requested, '٩) شرط الدفع اتحفظ', row && row.pay_terms_requested);

  const d2 = await call('POST', '/api/portal/requests/draft', T, Object.assign({}, step, { to_place: 'طنطا', tons: 30 }));
  const j2 = J(d2);
  ok(d2.status === 200 && j2 && j2.reused === true && j2.code === code, '١٠) مسودة تانية بتحدّث نفس المسودة (مش مسودة جديدة)', j2);
  const row2 = code ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) : null;
  ok(!!row2 && row2.to_place === 'طنطا' && Number(row2.tons) === 30, '١١) التعديل اتحفظ على نفس المسودة', row2 && [row2.to_place, row2.tons]);

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('EXC ' + (e && e.stack || e)); process.exit(1); });
