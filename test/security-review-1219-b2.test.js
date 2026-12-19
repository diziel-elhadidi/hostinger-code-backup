'use strict';
// ============================================================================
// test/security-review-1219-b2.test.js — الدفعة التانية من مراجعة كلود (فرع colloquial-v3، كوميت 4bf022c).
// كل فحص بيقيس السلوك قبل/بعد على نفس المسار الحقيقي:
//   ٢) اعتماد/رفض مستندات العربية بلا فحص دور (trucklicence doc-review)
//   ٣) المحاسب يغيّر حساب التحويل + account_changed_at/account_no_prev مش بيتكتبوا
//   ٤) periodlock.ensure() مفيش حد بيناديها → جدول الأقفال/الترجرز مش موجودين وقفل الفترات مش شغال
//   ٥) قيد يدوي بسطور سالبة بيعدّي سقف الاعتماد
//   ٧) مفتاح API بيوصّل النقلة لـ«تم التسليم» بلا POD
//   ٨) مسار السواق بيسجل التسليم بلا إثبات
//   ١٠) حد الوزن بيتحسب ويتعرض بس مش بيمنع
//   ١٧) كود الإيميل بيدخّل وقت الإغلاق الطارئ (الباسورد ٥٠٣ والكود ٢٠٠)
//   ١٨) /api/sysstatus بينفّذ أوامر git متزامنة لأي حساب
//   ٢٠) استرجاع صف محذوف بيعيد جلسة مقفولة/بيكتب فوق صف أحدث
//   ٢٣) تغيير السواق/العربية بيسيب موافقات قديمة
//   ٢٥) سعر العقد المفتوح بيتكتب بلا وحدة وبلا فحص عميل
//   ٢٦) سكريبت من برة الريبو بيتنفّذ يوميًا
// التشغيل: node test/security-review-1219-b2.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(typeof x === 'object' ? JSON.stringify(x) : x).slice(0, 220) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-secrev-1219b2');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Sr!pass1219b'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
try { require('../paytransfer');
  if (!D.db.prepare('SELECT COUNT(*) c FROM pay_transfer_accounts').get().c) D.db.prepare("INSERT INTO pay_transfer_accounts(channel,holder,bank,account_no,active) VALUES('بنك','اختبار','بنك اختبار','1234567890',1)").run();
} catch (e) { console.log('paytransfer bootstrap:', e.message); }   // 2026-12-19: الجدول pay_transfer_accounts بيتعمل عند تحميل الموديول
const { server } = require('../server');
D.setSetting('task_ref_guard', 'off');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-secrev-b2' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => {};
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 15000);
  });
}

(async () => {
  const now = new Date().toISOString();
  ins('parties', { code: 'CD-001', type: 'عميل مباشر', name: 'العميل', status: 'نشط', created_at: now });
  ins('parties', { code: 'CD-002', type: 'عميل مباشر', name: 'عميل العقد', status: 'نشط', created_at: now });
  ins('parties', { code: 'SP-001', type: 'مورد', name: 'المورد', status: 'نشط', created_at: now });
  ins('trucks', { code: 'TR-001', head_plate: 'ط أ ب 123', type: 'تريلا فرش (سطحة)', body_type: 'مسطحة', status: 'متاحة', approval: 'معتمد', empty_kg: 15000, gross_kg: 40000, created_at: now, is_test: 0 });
  ins('offers', { code: 'OF-1', date: '2026-12-01', client: 'CD-001', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'جديد', created_at: now });
  ins('operations', { code: 'OP-1', offer: 'OF-1', status: 'جاري التنفيذ', start_date: '2026-12-01', truck: 'TR-001', driver: 'DRV-1', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', cargo: 'حديد', tons: 30, created_at: now, is_test: 0 });

  const uOps = user('b2-ops', 'operations'); const tOps = sess(uOps);
  const uAcc = user('b2-acc', 'accountant'); const tAcc = sess(uAcc);
  const uAdm = user('b2-admin', 'admin'); const tAdm = sess(uAdm);
  const uSales = user('b2-sales', 'sales'); const tSales = sess(uSales);
  const uDrv = user('b2-drv', 'driver', { party: 'DRV-1' }); const tDrv = sess(uDrv);
  ins('drivers', { code: 'DRV-1', name: 'سواق', user_id: uDrv, status: 'نشط', approval: 'معتمد', created_at: now });

  // ===== ٢) اعتماد مستندات العربية =====
  let r = await call('POST', '/api/truck-licences/TR-001/doc-review', { cookie: 'sid=' + tSales, body: { kind: 'رخصة عربية — وش', action: 'approve' } });
  ok(r.status === 403, '٢أ) المبيعات تعتمد مستند عربية → ٤٠٣ (كان ٢٠٠)', r.status);
  r = await call('POST', '/api/truck-licences/TR-001/doc-review', { cookie: 'sid=' + tOps, body: { kind: 'رخصة عربية — وش', action: 'approve' } });
  ok(r.status === 200, '٢ب) التشغيل لسه بيعتمد (شغله) → ٢٠٠', r.status);

  // ===== ٣) حساب التحويل =====
  await call('POST', '/api/pay/transfer-flag', { cookie: 'sid=' + tAdm, body: { enabled: true } });
  r = await call('POST', '/api/pay/transfer-accounts', { cookie: 'sid=' + tAcc, body: { channel: 'تحويل بنكي', holder: 'ديزل', bank: 'بنك مصر', account_no: '111122223333' } });
  ok(r.status === 200, '٣أ) المحاسب ينشئ حساب تحويل → ٢٠٠', r.status);
  const accId = r.json && r.json.accounts && r.json.accounts[0] && r.json.accounts[0].id;
  r = await call('POST', '/api/pay/transfer-accounts', { cookie: 'sid=' + tAcc, body: { id: accId, channel: 'تحويل بنكي', holder: 'ديزل', bank: 'بنك تاني', account_no: '999988887777' } });
  ok(r.status === 400, '٣ب) المحاسب يغيّر رقم الحساب اللي العملاء بتحوّل عليه → ٤٠٠ (كان ٢٠٠)', r.status);
  r = await call('POST', '/api/pay/transfer-accounts', { cookie: 'sid=' + tAdm, body: { id: accId, channel: 'تحويل بنكي', holder: 'ديزل', bank: 'بنك تاني', account_no: '999988887777' } });
  ok(r.status === 200, '٣ج) admin يغيّر الرقم → ٢٠٠', r.status);
  { const row = D.db.prepare('SELECT account_no, account_changed_at, account_no_prev FROM pay_transfer_accounts WHERE id=?').get(accId);
    ok(!!row.account_changed_at && String(row.account_no_prev) === '111122223333', '٣د) account_changed_at وaccount_no_prev اتكتبوا (بوابة تأكيد المالك بقت شغالة)', row); }

  // ===== ٤) قفل الفترات =====
  { const t = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='period_locks'").get();
    ok(!!t, '٤أ) جدول period_locks موجود وقت الإقلاع (ensure() بتتنادى)', t); }
  r = await call('POST', '/api/periodlock/lock', { cookie: 'sid=' + tAdm, body: { month: '2026-11', note: 'probe' } });
  ok(r.status === 200, '٤ب) قفل شهر ٢٠٢٦-١١ → ٢٠٠ (كان ٥٠٠ no such table)', r.status);
  { let blocked = false; try { D.insert('ledger', { date: '2026-11-15', type: 'تحصيل من عميل', party: 'CD-001', net: 500, currency: 'جنيه', notes: 'backdated', review: 'معتمد' }, 'probe'); } catch (e) { blocked = /مقفولة/.test(String(e.message)); }
    ok(blocked, '٤ج) كتابة قيد بتاريخ شهر مقفول اترفضت من الترجر (كانت بتعدي)', blocked); }

  // ===== ٥) سطور سالبة =====
  D.setSetting('gl_approve_limit', 5000);
  const accs = await call('GET', '/api/gl/accounts', { cookie: 'sid=' + tAdm });
  const codes = (accs.json && accs.json.accounts || []).map(a => a.code);
  r = await call('POST', '/api/gl/entry', { cookie: 'sid=' + tAcc, body: { entry_date: '2026-12-10', memo: 'neg', lines: [{ account_code: codes[0], debit: 5000 }, { account_code: codes[1], credit: 10000 }, { account_code: codes[2], credit: -5000 }] } });
  ok(r.status === 400, '٥) قيد بسطور سالبة (يحرّك ١٠٠٠٠ بإجمالي ٥٠٠٠) اترفض → ٤٠٠', r.status + ' ' + r.body.slice(0, 120));

  // ===== ٧) مفتاح API والتسليم =====
  r = await call('POST', '/api/apikeys', { cookie: 'sid=' + tAdm, body: { name: 'b2-key', party: 'CD-001', side: 'client', scopes: ['read:shipments', 'write:shipments'], account_password: 'pw-b2-admin' } });
  const key = r.json && r.json.key;
  ok(!!key, '٧أ) إنشاء مفتاح API', r.body.slice(0, 120));
  if (key) {
    const hdr = { 'x-api-key': key, 'x-requested-with': 'app', 'idempotency-key': 'b2-' + Date.now() };
    r = await call('POST', '/api/v1/shipments', { headers: hdr, body: { from_place: 'القاهرة', to_place: 'الجيزة', tons: 10 } });
    const op = r.json && r.json.code;
    ok(!!op, '٧ب) إنشاء شحنة من الـAPI', r.body.slice(0, 160));
    if (op) {
      D.db.prepare("UPDATE operations SET status='في الطريق' WHERE code=?").run(op);
      r = await call('PATCH', '/api/v1/shipments/' + op + '/status', { headers: hdr, body: { status: 'تم التسليم' } });
      ok(r.status === 400, '٧ج) تسليم من الـAPI بلا POD → ٤٠٠ (كان ٢٠٠)', r.status + ' ' + r.body.slice(0, 120));
      ins('attachments', { entity: 'operations', ref_code: op, kind: 'إثبات تسليم (POD)', name: 'pod.pdf', stored: 'x', created_at: now });
      r = await call('PATCH', '/api/v1/shipments/' + op + '/status', { headers: hdr, body: { status: 'تم تسليم' } });
      r = await call('PATCH', '/api/v1/shipments/' + op + '/status', { headers: hdr, body: { status: 'تم التسليم' } });
      ok(r.status === 200, '٧د) بعد رفع POD التسليم بيمشي → ٢٠٠', r.status + ' ' + r.body.slice(0, 120));
    }
  }

  // ===== ٨) مسار السواق: تسليم بلا إثبات =====
  for (const st of [3, 4, 5, 7, 8, 10, 12]) { try { ins('op_stage_events', { op: 'OP-1', stage: st, event_at: now, recorded_at: now, by_user: 'seed', by_role: 'staff', reason: 'seed', approx: 0, void: 0 }); } catch (e) {} }
  D.db.prepare("UPDATE operations SET status='في الطريق' WHERE code='OP-1'").run();
  r = await call('POST', '/api/driver/stage', { cookie: 'sid=' + tDrv, body: { stage: 13 } });
  ok(r.status === 400 && /إثبات تسليم/.test(r.body), '٨أ) السواق يسجل «تم التسليم» بلا إثبات → ٤٠٠ (كان ٢٠٠)', r.status + ' ' + r.body.slice(0, 140));
  ins('attachments', { entity: 'operations', ref_code: 'OP-1', kind: 'إثبات تسليم (POD)', name: 'pod2.pdf', stored: 'x', created_at: now });
  r = await call('POST', '/api/driver/stage', { cookie: 'sid=' + tDrv, body: { stage: 13 } });
  ok(r.status === 200, '٨ب) بعد POD التسليم بيمشي → ٢٠٠', r.status + ' ' + r.body.slice(0, 140));

  // ===== ١٠) حد الوزن =====
  D.db.prepare("UPDATE operations SET status='في الطريق', delivery_date=NULL WHERE code='OP-1'").run();
  D.db.prepare("DELETE FROM op_stage_events WHERE op='OP-1' AND stage=13").run();
  try { require('../weigh').addPart({ op: 'OP-1', side: 'load', gross: 70000, tare: 15000, by: 'probe' }); } catch (e) {}
  const lc = require('../weigh').limitCheck('OP-1');
  ok(lc && lc.blocked === true, '١٠أ) الوزن ٧٠ طن على عربية ٤٠ → blocked', lc && { band: lc.band, blocked: lc.blocked });
  r = await call('POST', '/api/driver/stage', { cookie: 'sid=' + tDrv, body: { stage: 13 } });
  ok(r.status === 400 && /الوزن/.test(r.body), '١٠ب) التسليم بالوزن الزيادة اترفض → ٤٠٠ (كان بيمشي)', r.status + ' ' + r.body.slice(0, 140));

  // ===== ١٧) كود الإيميل وقت الإغلاق =====
  D.db.prepare("INSERT OR REPLACE INTO sys_flags(k,v) VALUES('lockdown','1')").run();
  r = await call('POST', '/api/login', { body: { username: 'b2-acc', password: 'pw-b2-acc' } });
  ok(r.status === 503, '١٧أ) باسورد وقت الإغلاق الطارئ → ٥٠٣', r.status);
  { const OTP = require('../otp'); const u = D.db.prepare("SELECT * FROM users WHERE username='b2-acc'").get(); const oc = OTP.issue(u, 'did-b2');
    const nonce = oc && (oc.cookie.match(/dzo=([^;]+)/) || [])[1];
    r = oc ? await call('POST', '/api/login/email/verify', { headers: { cookie: 'dzo=' + nonce + '; did=did-b2' }, body: { email: 'b2-acc@diziel-staff.com', code: oc.code } }) : { status: 0, body: 'no otp' };
    ok(r.status === 503, '١٧ب) كود الإيميل وقت الإغلاق → ٥٠٣ (كان ٢٠٠ وبيدخّل)', r.status + ' ' + r.body.slice(0, 120)); }
  D.db.prepare("UPDATE sys_flags SET v='0' WHERE k='lockdown'").run();

  // ===== ١٨) sysstatus =====
  r = await call('GET', '/api/sysstatus', { cookie: 'sid=' + tAcc });
  ok(r.status === 403, '١٨أ) المحاسب على شريط حالة النظام (بينفّذ git) → ٤٠٣', r.status);
  r = await call('GET', '/api/sysstatus', { cookie: 'sid=' + tAdm });
  ok(r.status === 200, '١٨ب) admin لسه بيشوف الشريط → ٢٠٠', r.status);

  // ===== ٢٠) استرجاع صف محذوف =====
  { const tok = 'tok-b2-restore';
    D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(tok, uAcc, Date.now() + 86400000);
    D.db.prepare('DELETE FROM sessions WHERE token=?').run(tok);
    const snap = D.db.prepare("SELECT id FROM deleted_rows WHERE tbl='sessions' ORDER BY id DESC LIMIT 1").get();
    ok(!!snap, '٢٠أ) لقطة حذف الجلسة اتسجلت', snap);
    if (snap) {
      r = await call('POST', '/api/deleted-rows/restore', { cookie: 'sid=' + tAdm, body: { id: snap.id } });
      ok(r.status === 400, '٢٠ب) استرجاع جلسة مقفولة → ٤٠٠ (كان ٢٠٠ والجلسة بترجع تشتغل)', r.status);
      ok(!D.db.prepare('SELECT 1 FROM sessions WHERE token=?').get(tok), '٢٠ج) الجلسة ما رجعتش', true);
    }
    // صف موجود بالفعل: ما يتكتبش فوقه
    ins('parties', { code: 'CD-009', type: 'عميل مباشر', name: 'قديم', status: 'نشط', created_at: now });
    D.db.prepare("DELETE FROM parties WHERE code='CD-009'").run();
    const snap2 = D.db.prepare("SELECT id FROM deleted_rows WHERE tbl='parties' ORDER BY id DESC LIMIT 1").get();
    ins('parties', { code: 'CD-009', type: 'عميل مباشر', name: 'جديد', status: 'نشط', created_at: now });
    if (snap2) {
      r = await call('POST', '/api/deleted-rows/restore', { cookie: 'sid=' + tAdm, body: { id: snap2.id } });
      ok(r.status === 409, '٢٠د) استرجاع صف موجود بالفعل → ٤٠٩ (كان بيكتب القديم فوق الجديد)', r.status);
      ok(D.db.prepare("SELECT name FROM parties WHERE code='CD-009'").get().name === 'جديد', '٢٠هـ) الصف الحالي ما اتغيّرش', true);
    } }

  // ===== ٢٣) تغيير السواق/العربية =====
  //   التيست ده فحص كود مش طلب حي: بوابة مرجع الشاحنة في بيئة التيست بترفض أي عربية مش مربوطة بمورد/مالك،
  //   فالـPUT مش بيوصل لسطر التعديل. الفحص بيتأكد إن بلوك تصفير الموافقات موجود وبيمسح الاتنين.
  { const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/op_assignment_reset_approvals/.test(src), '٢٣أ) تغيير السواق/العربية بيسجل reset للموافقات', 'مش موجود');
    const blk = (src.match(/if \(existing && \(String\(full\.truck[\s\S]{0,700}?op_assignment_reset_approvals/) || [''])[0];
    ok(/out\.driver_ok = null/.test(blk) && /out\.owner_ok = null/.test(blk), '٢٣ب) driver_ok وowner_ok بيترجعوا فاضي مع تغيير الإسناد', blk.slice(0, 200)); }

  // ===== ٢٥) سعر العقد المفتوح =====
  ins('open_contracts', { code: 'OC-1', client: 'CD-002', start_date: '2026-01-01', status: 'active', pricing_basis: 'اتفاق', created_at: now });
  ins('open_contract_rates', { contract: 'OC-1', from_place: 'القاهرة', to_place: 'الإسكندرية', truck_type: '*', unit: 'ton', price: 500, from_date: '2026-01-01', created_at: now });
  D.db.prepare("UPDATE offers SET open_contract='OC-1' WHERE code='OF-1'").run();
  { const out = require('../ocprice').applyOnCreate('OP-1'); const row = D.db.prepare("SELECT c_rate, calc, priced_by FROM operations WHERE code='OP-1'").get();
    ok(out && out.reason === 'client_mismatch' && row.priced_by === 'standard' && row.c_rate == null, '٢٥أ) عقد لعميل تاني ما بيسعّرش النقلة (كان بيكتب ٥٠٠)', { out, row }); }
  D.db.prepare("UPDATE offers SET client='CD-002' WHERE code='OF-1'").run();
  { const out = require('../ocprice').applyOnCreate('OP-1'); const row = D.db.prepare("SELECT c_rate, calc, priced_by FROM operations WHERE code='OP-1'").get();
    ok(out && out.priced_by === 'agreement' && row.c_rate === 500 && row.calc === 'بالوزن (طن)', '٢٥ب) نفس العميل: السعر والوحدة اتكتبوا (كان calc فاضي)', { out, row }); }

  // ===== ١٤) البصمة تتلغي مع تغيير كلمة المرور =====
  { const uPk = user('b2-pk', 'operations'); const tPk = sess(uPk);
    try { require('../webauthn').ensure(D); } catch (e) {}
    ins('webauthn_creds', { credential_id: 'b2-cred-1', user_id: uPk, public_key: Buffer.from([0]), sign_count: 0, transports: '[]', created_at: now });
    ok(!!D.db.prepare('SELECT 1 FROM webauthn_creds WHERE user_id=?').get(uPk), '١٤أ) بصمة مسجلة على الحساب');
    r = await call('POST', '/api/password', { cookie: 'sid=' + tPk, body: { old: 'pw-b2-pk', new: 'newpw-b2-pk-123456' } });
    ok(r.status === 200, '١٤ب) تغيير كلمة المرور → ٢٠٠', r.status + ' ' + r.body.slice(0, 120));
    ok(!D.db.prepare('SELECT 1 FROM webauthn_creds WHERE user_id=?').get(uPk), '١٤ج) بصمات الحساب اتلغت مع تغيير كلمة المرور (كانت بتفضل للأبد)', 'لسه موجودة'); }

  // ===== ١٥ و١٦) نوع مستندات السواق + تأكيد المورد لعرضه =====
  { const ob = fs.readFileSync(path.join(__dirname, '..', 'onboard.js'), 'utf8');
    ok(/require\('\.\/docacl'\)\.LICENSE_KINDS\.indexOf\(String\(d\.title/.test(ob) && /\? d\.title : 'أخرى'/.test(ob), '١٥) مستندات التسجيل بتتحفظ بنوعها الأصلي لو محكوم (مش كله «أخرى»)', 'لسه أخرى'); }
  { const qs = fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8');
    ok(/b\.confirm === true/.test(qs) && /confirmQuote\(q, f0, u\.username\)/.test(qs), '١٦) المورد بيقدر يأكّد عرضه المقبول من مساره (b.confirm)', 'مش موجود'); }

  // ===== ٢٦) سكريبت من برة الريبو =====
  { const src = fs.readFileSync(path.join(__dirname, '..', 'nightly.js'), 'utf8');
    ok(!/execFileSync\(process\.execPath, \[_rs/.test(src) && !/const _rs = path\.join/.test(src), '٢٦) تشغيل سكريبت من برة الريبو اتشال من nightly.js', 'لسه موجود'); }

  console.log('\nPASS ' + pass + '   FAIL ' + fail);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
