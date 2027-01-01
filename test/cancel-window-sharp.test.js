'use strict';
// test/cancel-window-sharp.test.js — CANCEL-WINDOW (مهلة انسحاب المورد)
// البند: العرض المقبول بيدّي المورد مهلة انسحاب محسوبة من إعداد quote_cancel_minutes (افتراضي ١٥ دقيقة)،
// والمهلة بتتخزن على العرض وقت القبول — فتغيير الإعداد بعدين مايغيّرش عرض اتقبل قبله.
// ملاحظة: كود المهلة (cancel_until) أقدم من كوميت القرارات 94c5820 — الدليل هنا «وجود وسلوك على الرأس».
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-cancelwin-'));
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
  ins('parties', { code: 'SP-CW', name: 'مورد مهلة', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000055', is_test: 0 });
  ins('parties', { code: 'CL-CW', name: 'عميل مهلة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  // ٢٨ ديسمبر ٢٠٢٦ — تصحيح تهيئة (بأمر Main): بوابة السعر مقصودة (قرار محمد ٢٨ ديسمبر ٤:٠٦م:
  // سعر معتمد ⇒ قبول ٢٠٠ · غير معتمد ⇒ ٤٠٠). الفيكستشر كان بيحاول يقبل عرض من غير سعر معتمد،
  // فالسقوط كان في الفيكستشر مش في الكود. الحل: سعر على الطلب + اعتماد قبل القبول.
  ins('offers', { code: 'OF-CW', date: '2026-12-20', client: 'CL-CW', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, trucks_needed: 1, approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', price: 1000, is_test: 0 });
  ins('supplier_quotes', { code: 'Q-CW', offer: 'OF-CW', supplier: 'SP-CW', status: 'تم الرد', price: 1000, trucks: 1, requested_at: now, requested_by: 'ops', replied_at: now, deadline: new Date(Date.now() + 3600e3).toISOString() });
  try { require('../priceapprove').approve('OF-CW', { username: 'cw_ops' }, 'اعتماد سعر التهيئة'); } catch (e) { console.log('priceapprove: ' + e.message); }
  D.setSetting('quote_cancel_minutes', 15);
  const h = D.hashPw('pw-cw');
  const U = Number(ins('users', { username: 'cw_ops', name: 'تشغيل مهلة', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'cw@diziel-staff.com', email_verified: 1, phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-cw-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, created: Date.now(), last_seen: Date.now(), expires: Date.now() + 3600e3, expires_at: new Date(Date.now() + 3600e3).toISOString() });
  D.bump();

  const r = await call('POST', '/api/quotes/Q-CW/accept', tok, {});
  ok(r.status === 200, 'قبول العرض = ٢٠٠', { s: r.status, b: String(r.body).slice(0, 200) });
  const row = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-CW'").get() || {};
  ok(row.status === 'مقبول', 'حالة العرض بقت «مقبول»', row.status);
  const cu = row.cancel_until ? Date.parse(row.cancel_until) : NaN;
  ok(Number.isFinite(cu), 'المهلة اتخزنت على العرض (cancel_until)', row.cancel_until);
  const mins = (cu - Date.now()) / 60000;
  ok(mins > 13 && mins <= 15.5, 'المهلة ≈ ١٥ دقيقة من الإعداد (quote_cancel_minutes)', Math.round(mins));

  D.setSetting('quote_cancel_minutes', 60);
  const after = D.db.prepare("SELECT cancel_until FROM supplier_quotes WHERE code='Q-CW'").get() || {};
  ok(String(after.cancel_until) === String(row.cancel_until), 'تغيير الإعداد مايغيّرش مهلة عرض اتقبل قبله', { before: row.cancel_until, after: after.cancel_until });

  console.log('\nCANCEL-WINDOW: ' + pass + ' passed, ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
