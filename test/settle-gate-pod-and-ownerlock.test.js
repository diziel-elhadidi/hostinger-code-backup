'use strict';
// test/settle-gate-pod-and-ownerlock.test.js — SETTLE-GATE-POD-AND-OWNERLOCK (٢٥ ديسمبر ٢٠٢٦)
// البند: العميل ما يقفلش تسوية نقلة من غير إثبات تسليم (POD)، ومن غير ما حق صاحب العربية يبقى
// محجوز/مقفول، ومن غير أثر في التدقيق. المرجع السلوكي: instinct/portal-client-1222 · 7786ea01.
// التحقق على الكود الحالي (release): المنطق موجود في portal.js (راوت settle-ok) وبيعتمد على
// stages.deliveryProofOk + ownerlock.isLocked + ownerlock.amountOf، وكل محاولة مرفوضة بتتسجل في
// audit. التيست ده بيثبته من بره بالـHTTP على السيرفر الحقيقي (نفس مسار العميل).
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('setgate-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const K = require('../compute'); const { server } = require('../server'); const { Readable } = require('node:stream');
try { require('../ownerlock').ensure(); } catch (e) {}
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
(async () => {
  const P = 'C-SG1';
  ins('parties', { code: P, name: 'عميل إقفال (SETTLE-GATE)', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000120', email: 'sg@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'sg_u', name: 'عميل إقفال', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'sg@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const T = ses(U, 'sg');
  const mkOffer = (code) => ins('offers', { code: 'OF-' + code, client: P, status: 'تم الاتفاق', approval: 'معتمد', cargo: 'بضاعة', is_test: 0 });
  const mkOp = (code) => { mkOffer(code); return ins('operations', { code, offer: 'OF-' + code, status: 'تم التسليم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', supplier_price: 1000, client_price: 1500, c_cur: 'جنيه', is_test: 0, approval: 'معتمد' }); };
  const mkPod = (code) => ins('attachments', { entity: 'operations', ref_code: code, kind: K.POD_KIND, name: 'pod.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: new Date().toISOString(), created_by: 'ops' });
  // POD-MISSING-TWO-SOURCES (٣٠ ديسمبر ٢٠٢٦): إثبات التسليم المكتمل = صورة POD **+ توقيع المستلم**.
  //   التيست كان بيحط صورة بس، فالبوابة بترفضه صح — الفيكستشر هو اللي كان قديم.
  const mkSig = (code) => { const bol = Number(ins('bols', { op_code: code, bol_no: 'BOL-' + code, seal_no: 'SEAL-' + code, verify_code: 'VC-' + code, snapshot: '{}', issued_by: 'test', issued_at: new Date().toISOString(), status: 'صادرة', created_at: new Date().toISOString() }).lastInsertRowid); return ins('bol_signatures', { bol_id: bol, version: 1, role: 'receiver', name: 'مستلم', signer_name: 'مستلم', method: 'توقيع على الشاشة', signed_at: new Date().toISOString() }); };
  const mkLock = (code, amount) => ins('owner_payables', { operation: code, version: 1, currency: 'جنيه', supplier_price: 1000, deductions: 0, amount, status: 'مقفول', locked_at: new Date().toISOString(), locked_by: 'ops' });
  mkOp('OP-SG-A'); mkOp('OP-SG-B'); mkOp('OP-SG-C'); mkOp('OP-SG-D'); mkOp('OP-SG-E');
  mkPod('OP-SG-B'); mkPod('OP-SG-C'); mkPod('OP-SG-D');
  mkSig('OP-SG-B'); mkSig('OP-SG-C'); mkSig('OP-SG-D');
  // OP-SG-F: صورة POD **بلا توقيع** — لازم تتوقف على إثبات التسليم
  mkOp('OP-SG-F'); mkPod('OP-SG-F');
  mkLock('OP-SG-C', 500); mkLock('OP-SG-D', 0); mkLock('OP-SG-E', 500);
  D.bump();

  const go = async (code) => { const r = await call('POST', '/api/portal/shipments/' + code + '/settle-ok', T, { ok: true }); return { s: r.status, j: J(r) }; };
  let x = await go('OP-SG-A');
  ok(x.s === 400 && /إثبات تسليم/.test(String((x.j && x.j.error) || '')), 'بدون POD وبدون قفل = ٤٠٠ (إثبات التسليم أولًا)', { s: x.s, e: x.j && x.j.error });
  x = await go('OP-SG-B');
  ok(x.s === 400 && /حق صاحب العربية/.test(String((x.j && x.j.error) || '')), 'POD موجود وقفل ناقص = ٤٠٠ (حق صاحب العربية)', { s: x.s, e: x.j && x.j.error });
  x = await go('OP-SG-F');
  ok(x.s === 400 && /إثبات تسليم/.test(String((x.j && x.j.error) || '')), 'صورة POD بلا توقيع مستلم = ٤٠٠ (إثبات التسليم ناقص)', { s: x.s, e: x.j && x.j.error });
  x = await go('OP-SG-E');
  ok(x.s === 400 && /إثبات تسليم/.test(String((x.j && x.j.error) || '')), 'قفل موجود وإثبات التسليم ناقص = ٤٠٠ (إثبات التسليم)', { s: x.s, e: x.j && x.j.error });
  x = await go('OP-SG-C');
  ok(x.s === 200 && String((x.j || {}).settle_client_ok) === 'موافق' && !(x.j || {}).owner_warn, 'POD + قفل بمبلغ = ٢٠٠ ومفيش تحذير', { s: x.s, j: x.j });
  x = await go('OP-SG-D');
  ok(x.s === 200 && String((x.j || {}).owner_warn || '') === 'حق صاحب العربية مقفول بصفر', 'قفل بصفر = ٢٠٠ مع تحذير «مقفول بصفر»', { s: x.s, j: x.j });
  let aud = 0; try { aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='settle_client_block_owner'").get().c); } catch (e) { aud = -1; }
  ok(aud >= 1, 'محاولة الإقفال بلا قفل اتسجلت في التدقيق', aud);
  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
