'use strict';
// test/uj-set-01-sharp.test.js — UJ-SET-01 (دليل أحدّ)
// البند: خمسة إعدادات كانوا بيرجعوا ٤٠٠ «مش بيتحفظ» رغم إن ليهم قارئ على السيرفر
// (discount_cap · maint_intervals · equip_kinds · equip_check_days · dead_email_domains)،
// وaccount_password مكانها غلط في القايمة. الإصلاح: معالج حفظ لكل واحد.
// الأب: f46e985^ (٤٠٠ SETTINGS_NOT_SAVED) · البناء: f46e985.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-set01-'));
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

(async () => {
  const h = D.hashPw('pw-set01');
  const A = Number(ins('users', { username: 'set01_admin', name: 'أدمن إعدادات', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'set01@diziel-staff.com', email_verified: 1, phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-set01-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: A, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  try { require('../itperms').grant('set01_admin', 'set01_admin', 'settings', 30); } catch (e) { console.log('منح صلاحية الإعدادات: ' + e.message); }

  let r = await call('PUT', '/api/settings', tok, { maint_intervals: { 'زيت وفلاتر': 12000, 'فرامل': 25000 } });
  ok(r.status === 200, 'حفظ فواصل الصيانة = ٢٠٠ (مش ٤٠٠ «مش بيتحفظ»)', { s: r.status, b: String(r.body).slice(0, 180) });
  const v = (D.getSettings() || {}).maint_intervals;
  ok(v && v['زيت وفلاتر'] === 12000 && v['فرامل'] === 25000, 'القيمة اتكتبت في القاعدة فعلًا', v);

  r = await call('PUT', '/api/settings', tok, { dead_email_domains: ['example.com'] });
  ok(r.status === 200, 'حفظ نطاقات البريد الميتة = ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });

  r = await call('PUT', '/api/settings', tok, { maint_intervals: { 'زيت': 0 } });
  ok(r.status === 400, 'قيمة غلط (صفر كم) = ٤٠٠ ومفيش تغيير', { s: r.status, b: String(r.body).slice(0, 160) });
  const v2 = (D.getSettings() || {}).maint_intervals;
  ok(v2 && v2['زيت وفلاتر'] === 12000, 'القيمة القديمة مااتغيرتش بعد الرفض', v2);

  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/const SETTINGS_NOT_SAVED = \[\];/.test(src), 'SETTINGS_NOT_SAVED فاضية (مفيش مفتاح بيترفض ٤٠٠)', (src.match(/const SETTINGS_NOT_SAVED = \[[^\]]*\]/) || [])[0]);

  console.log('\nUJ-SET-01: ' + pass + ' passed, ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
