'use strict';
// MONEYBOSS-PRICE-BEFORE-FIRST-PAYMENT (٢٦ ديسمبر ٢٠٢٦ — قرار محمد ١:٥٦ص):
//   المحاسب المسؤول (scope.moneyBoss = accountant + lead، أو admin) يعدّل سعر النقلة والنسب **قبل أول دفعة**.
//   البوابة كانت بترفضه عند فحص صلاحية الحقل (server.js:555-557) لأن حقول المال fin:true للمدير المالي والسيلز بس،
//   فياخد 403 «لا تملك صلاحية تعديل البيانات المالية» على نولون العميل — رغم إن مسار قفل السعر (server.js:683-699)
//   بيعتبره صاحب الصلاحية قبل الدفعة. بعد أول دفعة تفضل القايمة المسمّاة في paygateauth [3,159] هي المسموح لها.
// الحكم: بيفشل على faf21856 (الحالة ١ بترجع 403) وبيعدّي على الفرع.
//   node test/moneyboss-price-before-first-payment-1226.test.js
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('mbprice-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = "Gr!pass1234"; process.env.DIZIEL_TEST_FAST_LOGIN = "1"; process.env.LSNODE_ROOT = "/x/test.diziel.app";
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', 'x-edit-reason': 'تصحيح سعر النقلة — قرار المحاسب المسؤول (٢٦ ديسمبر ٢٠٢٦)', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const err = (r) => String((J(r) || {}).error || (J(r) || {}).message || r.body || '').slice(0, 200);

(async () => {
  const P = 'C-MBP1';
  ins('parties', { code: P, name: 'عميل سعر (MONEYBOSS-PRICE)', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000131', is_test: 0 });
  const mkUser = (un, role) => Number(ins('users', { username: un, name: un, role, salt: 's', hash: 'h', phone_verified: 1, email_verified: 1, active: 1, must_change: 0, email: un + '@x.co' }).lastInsertRowid);
  const U_ACC_MGR = mkUser('mbp_accmgr', 'acc_mgr');        // مدير حسابات = accountant + lead ⇒ scope.moneyBoss
  const U_ACC = mkUser('mbp_acc', 'accountant');            // محاسب عادي
  const U_EXEC = mkUser('mbp_exec', 'executive');           // مدير تنفيذي
  const T_MGR = ses(U_ACC_MGR, 'accmgr'), T_ACC = ses(U_ACC, 'acc'), T_EXEC = ses(U_EXEC, 'exec');

  const mkOp = (code) => {
    ins('offers', { code: 'OF-' + code, client: P, status: 'تم الاتفاق', approval: 'معتمد', cargo: 'بضاعة', is_test: 0 });
    ins('operations', { code, offer: 'OF-' + code, client: P, status: 'تم التسليم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', start_date: '2026-12-20', qty_plan: 10, s_rate: 1000, s_cur: 'جنيه', tons: 10, c_rate: 1500, c_cur: 'جنيه', calc: 'ثابت', is_test: 0, approval: 'معتمد' });
  };
  mkOp('OP-MBP-A');   // من غير أي دفعة
  mkOp('OP-MBP-B');   // عليها دفعة مسجلة
  ins('deposit_receipts', { code: 'DR-MBP-B', ledger_code: 'L-MBP-B', party: P, party_name: 'عميل سعر', operation: 'OP-MBP-B', currency: 'جنيه', amount: 500, method: 'نقدي', received_at: new Date().toISOString().slice(0, 10), received_by: 'mbp_acc', status: 'معتمد', created_by: 'mbp_acc', created_at: new Date().toISOString(), is_test: 0 });
  // التجهيز بيتأكد من نفس الجداول اللي hasFirstPayment بيقراها — من غير ما ينادي دالة موجودة على الفرع بس
  const paid = (code) => { try { return !!D.db.prepare('SELECT 1 AS x FROM deposit_receipts WHERE operation=? LIMIT 1').get(code); } catch (e) { return false; } };
  ok(paid('OP-MBP-B') === true && paid('OP-MBP-A') === false, 'صفر) التجهيز: A من غير دفعة · B عليها دفعة', { a: paid('OP-MBP-A'), b: paid('OP-MBP-B') });
  D.bump();

  const put = (code, tok, rate) => call('PUT', '/api/operations/' + code + '?show_test=0', tok, { c_rate: rate, price_override: 'تصحيح سعر النقلة بقرار المحاسب المسؤول' });
  const rateOf = (code) => (D.db.prepare('SELECT c_rate FROM operations WHERE code=?').get(code) || {}).c_rate;

  // ١) محاسب مسؤول قبل الدفعة ⇒ ٢٠٠ وبيتكتب فعلًا
  let r = await put('OP-MBP-A', T_MGR, 1520);
  ok(r.status === 200, '١) محاسب مسؤول قبل أول دفعة ⇒ ٢٠٠', { s: r.status, e: err(r) });
  ok(+rateOf('OP-MBP-A') === 1520, '١) السعر اتكتب فعلًا (مش ٢٠٠ كاذبة)', { c_rate: rateOf('OP-MBP-A') });

  // ٢) محاسب عادي قبل الدفعة ⇒ ٤٠٣
  r = await put('OP-MBP-A', T_ACC, 1700);
  ok(r.status === 403, '٢) محاسب عادي قبل الدفعة ⇒ ٤٠٣', { s: r.status, e: err(r) });
  ok(+rateOf('OP-MBP-A') === 1520, '٢) السعر ماتغيّرش', { c_rate: rateOf('OP-MBP-A') });

  // ٣) محاسب مسؤول بعد أول دفعة ⇒ ٤٠٣
  r = await put('OP-MBP-B', T_MGR, 1800);
  ok(r.status === 403, '٣) محاسب مسؤول بعد أول دفعة ⇒ ٤٠٣', { s: r.status, e: err(r) });
  ok(+rateOf('OP-MBP-B') === 1500, '٣) سعر النقلة اللي عليها دفعة ماتغيّرش', { c_rate: rateOf('OP-MBP-B') });

  // ٤) مدير تنفيذي ⇒ ٤٠٣
  r = await put('OP-MBP-A', T_EXEC, 1900);
  ok(r.status === 403, '٤) مدير تنفيذي ⇒ ٤٠٣', { s: r.status, e: err(r) });
  ok(+rateOf('OP-MBP-A') === 1520, '٤) السعر ماتغيّرش', { c_rate: rateOf('OP-MBP-A') });

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  console.log(fails ? '\nFAILED MBP — ' + fails + ' فشل' : '\nOK MBP — ٩/٩: صلاحية سعر النقلة قبل/بعد أول دفعة');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
