'use strict';
// ============================================================================
// OPEN-CONTRACT-REACHES-OPS — عقد العميل المفتوح لازم يوصل للأوبريشن (مراجعة)، والتسعير يفضل مقفول
// قرار محمد ١ يناير ٢٠٢٧ عبر main: الأوبريشن تشوف وتراجع العقد؛ التسعير لسه admin/executive (قرار ٧ ديسمبر).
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
  const P = 'C-CTR';
  ins('parties', { code: P, name: 'شركة العقد', type: 'عميل مباشر', client_class: 'شركة', national_id: '29001011234711', status: 'نشط', approval: 'معتمد', phone: '01000000311' });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: new Date().toISOString() });
  const UC = Number(ins('users', { username: 'ctr_client', name: 'عميل العقد', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'ctrc@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tokC = 'tok-ctr-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tokC, user_id: UC, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  const UO = Number(ins('users', { username: 'ctr_ops', name: 'أوبريشن', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'ctro@x.co' }).lastInsertRowid);
  const tokO = 'tok-ctro-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tokO, user_id: UO, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  // ١) عقد مفتوح جديد بحالة «بانتظار تسعير» — **شرط مسبق** (زرع مباشر).
  //    إنشاء العقد من مسار العميل بيمشي على بوابة مستندات الشركة (السجل التجاري/البطاقة الضريبية…)
  //    وده مسار تاني مش موضوع الفحص؛ الفحص هنا **قراءة الأوبريشن** للعقد.
  const _ins1 = ins('client_contracts', { party_code: P, kind: 'open', from_place: 'القاهرة', to_place: 'أسيوط', duration: '٣ شهور', trucks_count: 3, qty_type: 'trips', qty_value: 30, status: 'بانتظار تسعير', created_at: new Date().toISOString(), created_by: 'ctr_client' });
  const CID = Number(_ins1.lastInsertRowid);
  D.bump();
  ok(!!CID, '١) عقد مفتوح اتسجل بحالة «بانتظار تسعير»', CID);

  // ٢) الأوبريشن بتقرا العقود ⇒ ٢٠٠ والصف موجود بحالة «بانتظار تسعير»
  const g = await call('GET', '/api/client-contracts', tokO, null);
  const jg = J(g); const rows = (jg && jg.rows) || [];
  ok(g.status === 200, '٢) الأوبريشن بتقرا قايمة العقود ⇒ ٢٠٠', { s: g.status, e: jg && jg.error });
  const mine = rows.find((r) => String(r.id) === String(CID));
  ok(!!mine, '٢) العقد ظاهر عند الأوبريشن', rows.length);
  ok(mine && mine.status === 'بانتظار تسعير', '٢) وحالته «بانتظار تسعير»', mine && mine.status);

  // ٣) الضابط السالب: الأوبريشن تحاول تسعّر ⇒ ٤٠٣ (التسعير لسه مقفول)
  const pr = await call('POST', '/api/client-contracts/' + CID + '/price', tokO, { price: 50000, price_basis: 'total' });
  ok(pr.status === 403, '٣) التسعير لسه مقفول على الأوبريشن (٤٠٣)', { s: pr.status, e: (J(pr) || {}).error });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
