'use strict';
// ============================================================================
// DRIVER-TRIP-CHAT-NOT-LOADING (٣٩٦١) — شات الرحلة للسواق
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
  ins('parties', { code: 'P-CH', name: 'عميل الشات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-CH1', name: 'سواق الشات', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'TK-CH1', head_plate: 'TK-CH1', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-CH1', client: 'P-CH', driver: 'DR-CH1', truck: 'TK-CH1', status: 'جاري التنفيذ', approval: 'معتمد', start_date: new Date().toISOString().slice(0, 10), is_test: 0 });
  const U = Number(ins('users', { username: 'dr_chat', name: 'سواق الشات', role: 'driver', party: 'DR-CH1', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'drch@x.co', phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-ch-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  const t0 = Date.now();
  const r = await call('GET', '/api/chat/trips', tok, null);
  const ms = Date.now() - t0;
  const j = J(r);
  ok(r.status === 200, '١) قايمة شات النقلات للسواق ⇒ ٢٠٠', { s: r.status, e: (j || {}).error, body: String(r.body).slice(0, 120) });
  ok(ms < 5000, '١) الرد رجع بسرعة (مش معلّق)', ms + 'ms');
  const trips = (j && j.trips) || [];
  ok(Array.isArray(trips) && trips.some((t) => t.code === 'OP-CH1'), '١) النقلة ظاهرة في القايمة', trips.map((t) => t.code).slice(0, 5));

  const m = await call('GET', '/api/chat/OP-CH1', tok, null);
  const jm = J(m);
  ok(m.status === 200, '٢) فتح محادثة النقلة ⇒ ٢٠٠', { s: m.status, e: (jm || {}).error });
  ok(!!jm && (Array.isArray(jm.messages) || Array.isArray(jm.rows) || Array.isArray(jm.msgs)), '٢) الرد فيه مصفوفة رسايل', jm && Object.keys(jm).slice(0, 8));

  // ٣) السواق يبعت رسالة ⇒ تظهر في القراءة (الشات شغال مش معلّق)
  const send1 = await call('POST', '/api/chat/OP-CH1', tok, { body: 'وصلت نقطة التحميل' });
  ok(send1.status === 200, '٣) السواق بعت رسالة', { s: send1.status, e: (J(send1) || {}).error });
  const m2 = await call('GET', '/api/chat/OP-CH1', tok, null);
  const jm2 = J(m2) || {};
  const arr = jm2.messages || jm2.rows || jm2.msgs || [];
  ok(arr.some((x) => String(x.body || '').includes('وصلت نقطة التحميل')), '٣) الرسالة ظاهرة في القراءة', arr.length);

  // ٤) السواق غير المؤكَّد: الرد ٤٠٣ بكود مقروء (pv_locked) — الشات بيبان «جاري التحميل» لأن التطبيق
  //    بيعرض سبينر على ٤٠٣ بدل ما يقرا pv_locked ويوري «أكّد رقمك».
  const U2 = Number(ins('users', { username: 'dr_unver', name: 'سواق غير مؤكد', role: 'driver', party: 'DR-CH1', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'dru@x.co' }).lastInsertRowid);
  const tok2 = 'tok-chu-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok2, user_id: U2, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();
  const u1 = await call('GET', '/api/chat/trips', tok2, null);
  const ju = J(u1) || {};
  ok(u1.status === 403 && ju.pv_locked === true, '٤) غير المؤكَّد ⇒ ٤٠٣ بكود pv_locked مقروء (التطبيق يعرض السبب مش سبينر)', { s: u1.status, pv: ju.pv_locked, e: ju.error });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
