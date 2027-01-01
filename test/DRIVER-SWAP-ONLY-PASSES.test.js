'use strict';
// ============================================================================
// DRIVER-SWAP-ONLY-PASSES — تغيير السواق لوحده على نقلة جارية بيعدّي بتحذير، والقفل يفضل على تغيير العربية
// قرار محمد ١ يناير ٢٠٢٧: العربية أصلًا شغالة وتغيير السواق مش بيزوّد الخطر؛ القفل بيجمّد الأوبريشن.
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
  const P = 'C-DS', T1 = 'TR-DS1', T2 = 'TR-DS2';
  ins('parties', { code: P, name: 'عميل الإسناد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: T1, head_plate: T1, status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: T2, head_plate: T2, status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-DS1', name: 'سواق ١', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-DS2', name: 'سواق ٢', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-DS1', client: P, truck: T1, driver: 'DR-DS1', status: 'جاري التنفيذ', start_date: new Date().toISOString().slice(0, 10), is_test: 0 });
  const U = Number(ins('users', { username: 'ds_admin', name: 'أدمن إسناد', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'ds@x.co' }).lastInsertRowid);
  const tok = 'tok-ds-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  // ١) تغيير السواق لوحده (نفس العربية غير الموثّقة) ⇒ **مابقاش** بيتقفل بسبب العربية.
  //    السواق الجديد لسه بيتفحص بتوثيقه (ده صح — سواق جديد لازم ورق)، فالفحص بيقيس إن الرفض
  //    (لو حصل) سببه السواق مش العربية.
  const r1 = await call('PUT', '/api/operations/OP-DS1', tok, { driver: 'DR-DS2' });
  const e1 = String((J(r1) || {}).error || '');
  ok(!/توثيق العربية|تأمين العربية|ترخيص العربية/.test(e1), '١) الرفض مابقاش سببه العربية', { s: r1.status, e: e1.slice(0, 160) });
  ok(r1.status === 200 || /توثيق السواق|السواق DR-DS2/.test(e1), '١) التغيير عدّى أو اتقفل بتوثيق السواق نفسه', { s: r1.status, e: e1.slice(0, 160) });

  // ٢) الضابط: تغيير العربية ⇒ لسه بيتقفل (تأمينها ناقص)
  const r2 = await call('PUT', '/api/operations/OP-DS1', tok, { truck: T2 });
  const row2 = D.db.prepare('SELECT truck FROM operations WHERE code=?').get('OP-DS1');
  const e2 = String((J(r2) || {}).error || '');
  ok(r2.status >= 400 && row2.truck === T1 && /العربية/.test(e2), '٢) تغيير العربية لسه بيتقفل بسبب توثيق/تأمين العربية', { s: r2.status, truck: row2.truck, e: e2.slice(0, 160) });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
