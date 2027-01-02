'use strict';
// P04 · LINKING-SELF-APPROVE (٣١ ديسمبر ٢٠٢٦): فصل المهام على الفلوس — اللي سايق النقلة مايعتمدش صرفها بنفسه.
//   canApprovePayment (linking.js) كانت مكتوبة ونداءاتها صفر: سواق بدور «محاسب» كان بيقفل حسابه بإيده من
//   POST /api/operations/<code>/settle. التيست بيمشي على المسار الحقيقي (server.emit) بثلاث حالات:
//     (أ) السواق نفسه بيحاول يعتمد نقله ⇒ ٤٠٣ self_approve
//     (ب) نفس الحساب بيعتمد نقلة مش سايقها ⇒ ٢٠٠ (المنع بالهوية مش بالدور)
//   node test/p04-linking-self-approve.test.cjs
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('sgsettle-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = "Gr!pass1234"; process.env.DIZIEL_TEST_FAST_LOGIN = "1"; process.env.LSNODE_ROOT = "/x/test.diziel.app";
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const K = require('../compute'); const { server } = require('../server'); const { Readable } = require('node:stream');
try { require('../ownerlock').ensure(); } catch (e) {}
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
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
const err = (r) => String((J(r) || {}).error || (J(r) || {}).message || r.body || '').slice(0, 200);

(async () => {
  const P = 'C-SGS1';
  ins('parties', { code: P, name: 'عميل صرف (SPENDGATE-SETTLE)', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000121', is_test: 0 });
  const U = Number(ins('users', { username: 'sgs_admin', name: 'مدير صرف', role: "accountant", salt: "s", hash: "h", phone_verified: 1, email_verified: 1, active: 1, must_change: 0, email: 'sgs@x.co' }).lastInsertRowid);
  const T = ses(U, 'sgs');
  ins('trucks', { code: 'TR-SGS', head_plate: 'س س ١', type: 'نقلة', status: 'متاحة', owner1: 'OW-SGS', gross_kg: 20000, empty_kg: 8000, axle_config: '٣ محاور', is_test: 0 });
  for (const k of ["رخصة عربية", "التأمين", "إثبات ملكية", "صورة العربية — أمامي"]) ins("attachments", { entity: "trucks", ref_code: "TR-SGS", kind: k, name: k + ".pdf", mime: "application/pdf", size: 10, stored: "x", review: "معتمد", created_at: new Date().toISOString(), created_by: "ops" });
  ins("owner_pay_accounts", { owner_code: 'OW-SGS', active: 1, approved_at: new Date().toISOString(), approved_by: 'sgs_admin', created_at: new Date().toISOString() });
  try { D.setSetting("payout_gate_mode", "off"); } catch (e) {}
  try { D.setSetting("docscore", { gates: { trucks: { min: 0 }, drivers: { min: 0 } } }); } catch (e) {}
  // فصل المهام: حساب المحاسب ده نفسه مسجّل سائق على نفس العربية.
  const SELF_DRIVER = 'DR-SELF-P04';
  ins('drivers', { code: SELF_DRIVER, name: 'محاسب سايق', status: 'نشط', user_id: U, created_at: new Date().toISOString() });
  ins('drivers', { code: 'DR-OTHER-P04', name: 'سواق تاني', status: 'نشط', created_at: new Date().toISOString() });
  const mkOp = (code, driver) => {
    ins('offers', { code: 'OF-' + code, client: P, status: 'تم الاتفاق', approval: 'معتمد', cargo: 'بضاعة', is_test: 0 });
    ins('operations', { code, offer: 'OF-' + code, truck: 'TR-SGS', client: P, status: 'تم التسليم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', driver: driver || null, s_rate: 1000, s_cur: "جنيه", tons: 10, c_rate: 1500, c_cur: "جنيه", calc: 'ثابت', is_test: 0, approval: 'معتمد', settle_client_ok: 'موافق', settle_client_at: new Date().toISOString(), settle_client_by: 'sgs_admin' });
    ins('bols', { op_code: code, bol_no: "BOL-" + code, seal_no: "S-" + code, verify_code: "V-" + code, snapshot: "{}", issued_by: "ops", issued_at: new Date().toISOString(), status: "valid" });
    ins('attachments', { entity: 'operations', ref_code: code, kind: K.POD_KIND, name: 'pod.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: new Date().toISOString(), created_by: 'ops' });
  };
  const lock = (code, amount) => ins('owner_payables', { operation: code, version: 1, currency: 'جنيه', supplier_price: 1000, deductions: 0, amount, status: 'مقفول', locked_at: new Date().toISOString(), locked_by: 'ops' });
  mkOp('OP-SGS-A', SELF_DRIVER); mkOp('OP-SGS-B', 'DR-OTHER-P04'); mkOp('OP-SGS-C', SELF_DRIVER);
  D.bump();
  const go = (code, tok) => call('POST', '/api/operations/' + code + '/settle', tok || T, {});

  // (أ) السواق بيحاول يعتمد نقله هو — قبل أي شرط تاني (مفيش قفل هنا أصلًا).
  let r = await go('OP-SGS-A');
  ok(r.status === 403 && /فصل المهام|self_approve/.test(err(r) + JSON.stringify(J(r) || {})), 'السواق يعتمد مدفوعاته = ٤٠٣ مرفوض', { s: r.status, e: err(r) });

  // ٢ يناير ٢٠٢٧: (أ) فوق اتنفّذت وبوابة التوثيق على حدها الافتراضي (٦٠٪) — فلو الترتيب اتقلب، (أ) بترجع ٤٠٠
  //   بدل ٤٠٣. هنا بس بنفتح البوابة عشان (ب) تقيس الصلاحية على نقلة توثيقها ناقص، مش التوثيق.
  try { D.setSetting("docs_gate_min_drivers", 0); D.setSetting("docs_gate_min_trucks", 0); } catch (e) {}
  // (ب) نفس الحساب بيعتمد نقلة مش سايقها وبكل شروط الصرف ⇒ ٢٠٠.
  lock('OP-SGS-B', 100000);
  D.bump();
  r = await go('OP-SGS-B');
  ok(r.status === 200 && (J(r) || {}).ok === true, 'السواق يعتمد نقلة مش سايقها ⇒ ٢٠٠ (مفيش توسيع للمنع)', { s: r.status, e: err(r) });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + ((e && e.stack) || e)); process.exit(1); });
