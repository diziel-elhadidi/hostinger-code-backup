'use strict';
// test/instinct-audit-20261221.test.js
// ملاحظة ٢٥ ديسمبر: البوابات اتحوّلت من off لـwarn بقصد (شغل الفلوس). الهدف النهائي block —
// بند PAYMENT-GATES-13-OF-15-WARN لسه مفتوح لتحويل الباقي. warn مش الوضع النهائي.
// تدقيق 2026-12-21: النداءات اللي كانت بتضرب دوال مش موجودة في السيرفر.
// كل حالة هنا بتشتغل من غير قاعدة حقيقية: بنحقن D مزيف في require.cache قبل أي require،
// فالموديولات بتقرا الجداول اللي بنعملها في الذاكرة — مفيش DATA_DIR ولا حارس بيئة.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const cp = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const mem = new DatabaseSync(':memory:');

// جداول بأقل أعمدة الموديولات بتقراها وقت التحميل أو في الدوال اللي بنختبرها
mem.exec(`
CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, role TEXT, party TEXT, perms TEXT, active INTEGER DEFAULT 1, must_change INTEGER DEFAULT 0,
  totp_enabled INTEGER DEFAULT 0, totp_secret TEXT, totp_recovery TEXT, totp_last TEXT, salt TEXT, hash TEXT,
  twofa_grace TEXT, twofa_enroll_required INTEGER DEFAULT 0, twofa_enroll_set_at TEXT, last_login TEXT);
CREATE TABLE signup_docs (id INTEGER PRIMARY KEY, signup INTEGER, kind TEXT);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER, read_at TEXT, title TEXT, body TEXT, url TEXT, kind TEXT);
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER, expires TEXT, created TEXT, last_seen TEXT, did TEXT, active_party TEXT, active_role TEXT);
CREATE TABLE caps (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT, cap TEXT, granted_by TEXT, granted_at TEXT, expires_at TEXT, revoked_at TEXT, note TEXT);
CREATE TABLE supplier_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, offer TEXT, supplier TEXT, status TEXT, deadline TEXT,
  requested_at TEXT, target TEXT, price TEXT, basis TEXT, trucks TEXT, agreed TEXT, replied_at TEXT);
CREATE TABLE drivers (code TEXT PRIMARY KEY, user_id TEXT, name TEXT);
CREATE TABLE signups (id INTEGER PRIMARY KEY, kind TEXT, name TEXT, phone TEXT, status TEXT, agent TEXT, is_test TEXT);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE operations (id INTEGER PRIMARY KEY, code TEXT, status TEXT, driver TEXT, truck TEXT, client TEXT, supplier TEXT, offer TEXT, is_test TEXT);
CREATE TABLE offers (id INTEGER PRIMARY KEY, code TEXT, status TEXT, client TEXT, market TEXT, is_test TEXT);
CREATE TABLE parties (id INTEGER PRIMARY KEY, code TEXT, name TEXT, type TEXT, status TEXT, is_test TEXT);
CREATE TABLE audit (id INTEGER PRIMARY KEY, username TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT, at TEXT);
CREATE TABLE attachments (id INTEGER PRIMARY KEY, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, data TEXT, at TEXT);
CREATE TABLE tasks (id INTEGER PRIMARY KEY, code TEXT, status TEXT, created_by TEXT);
CREATE TABLE trucks (id INTEGER PRIMARY KEY, code TEXT, head_plate TEXT, type TEXT, is_test TEXT, axle_config TEXT, axles INTEGER, empty_kg REAL, gross_kg REAL);
CREATE TABLE agents (id INTEGER PRIMARY KEY, code TEXT, name TEXT, user_id TEXT);
CREATE TABLE roles (id INTEGER PRIMARY KEY, code TEXT);
CREATE TABLE agents_trucks (id INTEGER PRIMARY KEY, agent TEXT, truck TEXT);
CREATE TABLE auth_tokens (id INTEGER PRIMARY KEY, user_id INTEGER, token TEXT, hash TEXT, kind TEXT, expires TEXT, revoked_at TEXT, replaced_by TEXT, last_used TEXT);
CREATE TABLE period_locks (id INTEGER PRIMARY KEY, month TEXT, at TEXT);
CREATE TABLE contract_pay_terms (id INTEGER PRIMARY KEY, party_code TEXT, code TEXT, name TEXT, deposit_pct REAL, after_load_pct REAL, before_unload_pct REAL, active INTEGER, notes TEXT, created_at TEXT, updated_at TEXT);
`);

const SETTINGS = { twofa_deadline: '2027-01-15' };
const dbPath = path.join(ROOT, 'db.js');
const D = {
  db: mem,
  DATA_DIR: path.join(os.tmpdir(), 'dz-stub-audit'),
  now: () => new Date().toISOString(),
  nowISO: () => new Date().toISOString(),
  getSettings: () => SETTINGS,
  setSetting() { }, bump() { }, tx(fn) { return fn(); },
  audit(username, action, entity, entityId, detail) { try { mem.prepare('INSERT INTO audit(username,action,entity,entity_id,detail,at) VALUES(?,?,?,?,?,?)').run(String(username == null ? '' : username), String(action == null ? '' : action), String(entity == null ? '' : entity), String(entityId == null ? '' : entityId), JSON.stringify(detail == null ? null : detail), new Date().toISOString()); } catch (e) { } },
  noTest: () => '', hashPw: () => ({ salt: 's', hash: 'h' }), checkPw: () => true,
  insert: () => 'X1', update() { }, getRow(t, code) { try { if (t === 'trucks') return mem.prepare('SELECT * FROM trucks WHERE code=?').get(String(code)) || null; } catch (e) { } return null; }, entities: {}, MAN: {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: D, children: [], paths: [] };

let fails = 0;
const ok = (cond, msg, got) => { console.log((cond ? '✓ ' : '✗ ') + msg + (cond ? '' : ' — ' + JSON.stringify(got))); if (!cond) fails++; };
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

(async () => {
  // ١) moneydocs: صف cap صريح على مستند مالي لازم يتطبق (كان R.subjectOf مش موجودة → الفحص بيرمي ويبلع)
  let MD = {};
  try { MD = require(path.join(ROOT, 'moneydocs.js')); } catch (e) { ok(false, 'moneydocs.js اتحمّل', e.message); }
  mem.prepare("INSERT INTO caps(subject,cap,granted_by,granted_at,revoked_at) VALUES(?,?,?,?,NULL)").run('acc1', 'screen:invoices:pay', 'owner', new Date().toISOString());
  const accountant = { id: 1, username: 'acc1', role: 'operations' };   // الدور مش في قايمة pay، فالقرار لازم ييجي من الصف
  ok(MD.allows(accountant, 'invoices', 'pay') === true, 'moneydocs: صف cap صريح يفتح invoices.pay لدور مش في القايمة', MD.allows(accountant, 'invoices', 'pay'));
  mem.prepare("UPDATE caps SET revoked_at=? WHERE subject='acc1'").run(new Date().toISOString());
  ok(MD.allows(accountant, 'invoices', 'pay') === false, 'moneydocs: الصف الملغي مايفتحش', MD.allows(accountant, 'invoices', 'pay'));

  // ٢) portal: round2 لازم تكون موجودة في نطاق الملف (كانت undefined → تفصيل حساب النقلة للعميل بيرمي)
  const portalSrc = src('portal.js');
  ok(!/(^|[^.\w])round2\(/.test(portalSrc), 'portal.js: مفيش نداء لـ round2 مجردة', portalSrc.match(/[^.\w]round2\(/g));
  ok(typeof require(path.join(ROOT, 'compute.js')).round2 === 'function', 'compute.round2 موجودة (البديل المستخدم)');

  // ٣) agent: managedTrucksOf موجودة في links.js مش list.js
  const agentSrc = src('agent.js');
  ok(!/L\.managedTrucksOf/.test(agentSrc), 'agent.js: مفيش L.managedTrucksOf', (agentSrc.match(/L\.managedTrucksOf/g) || []).length);
  ok(/require\('\.\/links'\)\.managedTrucksOf/.test(agentSrc) || (/const LK = require\('\.\/links'\)/.test(agentSrc) && /LK\.managedTrucksOf\(/.test(agentSrc)), 'agent.js: بينادي links.managedTrucksOf', null);
  ok(typeof require(path.join(ROOT, 'links.js')).managedTrucksOf === 'function', 'links.managedTrucksOf موجودة');

  // ٤) portal: إشعار السائق — notify.driverUsers لازم تكون مُصدَّرة
  let NT = {};
  try { NT = require(path.join(ROOT, 'notify.js')); } catch (e) { ok(false, 'notify.js اتحمّل', e.message); }
  ok(typeof NT.driverUsers === 'function', 'notify.driverUsers مُصدَّرة');
  mem.prepare("INSERT INTO drivers(code,user_id) VALUES('DR1','7')").run();
  mem.prepare("INSERT INTO users(id,username,role,party,active) VALUES(7,'drv7','driver','DR1',1)").run();
  const ids = (typeof NT.driverUsers === 'function') ? NT.driverUsers('DR1') : 'driverUsers غير موجودة';
  ok(Array.isArray(ids) && ids.includes(7), 'notify.driverUsers بترجّع حساب السواق', ids);
  ok(typeof NT.driverUsers === 'function' && Array.isArray(NT.driverUsers('NOBODY')) && NT.driverUsers('NOBODY').length === 0, 'notify.driverUsers بكود مش موجود = []', typeof NT.driverUsers === 'function' ? NT.driverUsers('NOBODY') : 'غير موجودة');

  // ٥) telegrambot: openAsksFor + applyReply (البوت كان بيرمي عند أول رسالة من مورد)
  let Q = {};
  try { Q = require(path.join(ROOT, 'quotes.js')); } catch (e) { ok(false, 'quotes.js اتحمّل', e.message); }
  ok(typeof Q.openAsksFor === 'function', 'quotes.openAsksFor موجودة');
  ok(typeof Q.applyReply === 'function', 'quotes.applyReply مُصدَّرة');
  const STW = (Q.ST && Q.ST.wait) || 'بانتظار الرد', STV = (Q.ST && Q.ST.void) || 'ملغى';
  mem.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,deadline,requested_at) VALUES('Q-OPEN','F1','SUP1',?,NULL,?)").run(STW, new Date().toISOString());
  mem.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,deadline,requested_at) VALUES('Q-VOID','F2','SUP1',?,NULL,?)").run(STV, new Date().toISOString());
  const asks = (typeof Q.openAsksFor === 'function') ? Q.openAsksFor('SUP1') : 'openAsksFor غير موجودة';
  ok(Array.isArray(asks) && asks.length === 1 && asks[0].code === 'Q-OPEN', 'openAsksFor بترجّع الطلب المفتوح بس', Array.isArray(asks) ? asks.map((a) => a.code) : asks);

  // ٦) credit-gate: termsClass (credit-holds.js بيناديها)
  let CG = {};
  try { CG = require(path.join(ROOT, 'credit-gate.js')); } catch (e) { ok(false, 'credit-gate.js اتحمّل', e.message); }
  ok(typeof CG.termsClass === 'function', 'credit-gate.termsClass مُصدَّرة');
  ok(typeof CG.termsClass === 'function' && CG.termsClass('كاش') === 'cash' && CG.termsClass('') === 'unknown' && CG.termsClass('30 يوم') === 'credit', 'termsClass بتصنّف صح',
    typeof CG.termsClass === 'function' ? [CG.termsClass('كاش'), CG.termsClass(''), CG.termsClass('30 يوم')] : 'غير موجودة');

  // ٧) otp: TWOFA_DEADLINE (extras.js بيعرض deadline)
  let OTP = {};
  try { OTP = require(path.join(ROOT, 'otp.js')); } catch (e) { ok(false, 'otp.js اتحمّل', e.message); }
  ok(typeof OTP.TWOFA_DEADLINE === 'function', 'otp.TWOFA_DEADLINE مُصدَّرة');
  ok(typeof OTP.TWOFA_DEADLINE === 'function' && /^\d{4}-\d{2}-\d{2}$/.test(String(OTP.TWOFA_DEADLINE())), 'TWOFA_DEADLINE بترجّع تاريخ', typeof OTP.TWOFA_DEADLINE === 'function' ? OTP.TWOFA_DEADLINE() : 'غير موجودة');

  // ٨) driver: ownsOp (podpolicy بيسأل عنها قبل تسجيل إثبات التسليم)
  let DR = {};
  try { DR = require(path.join(ROOT, 'driver.js')); } catch (e) { ok(false, 'driver.js اتحمّل', e.message); }
  ok(typeof DR.ownsOp === 'function', 'driver.ownsOp موجودة');
  const drvUser = { id: 7, role: 'driver', party: 'DR1' };
  ok(typeof DR.ownsOp === 'function' && DR.ownsOp(drvUser, { driver: 'DR1' }) === true, 'ownsOp: السواق على نقلته = true', null);
  ok(typeof DR.ownsOp === 'function' && DR.ownsOp(drvUser, { driver: 'DR2' }) === false, 'ownsOp: نقلة سواق تاني = false', null);
  ok(typeof DR.ownsOp === 'function' && DR.ownsOp(null, { driver: 'DR1' }) === false, 'ownsOp: من غير مستخدم = false', null);

  // ٩) server: سبب رفض الجلسة بيقرا التوكن زي ما بيتخزن (مفيش D.th)
  const serverSrc = src('server.js');
  // 2026-12-24: تحديث بسبب كوميتات أحدث — b5fb6e53 (M17: الجلسات بتتخزن هاش) و0b835cfb (مراجعة أمنية ٢٢ ديسمبر).
  // D.th بقت موجودة في db.js ومستخدمة عن قصد: صفوف الجلسات القديمة خام والجديدة هاش.
  const dbFile = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'db.js'), 'utf8');
  ok(/function th\(/.test(dbFile) && /function sessionRow\(/.test(dbFile), 'db.js: th و sessionRow موجودين (خام + هاش)', null);
  ok(/D\.th\(/.test(serverSrc), 'server.js: بيمسح بالهاش كمان مش بالخام بس', (serverSrc.match(/D\.th\(/g) || []).length);
  ok(/D\.sessionRow\(/.test(serverSrc), 'server.js: sessWhy بتقرا الجلسة عبر db.sessionRow (خام أو هاش)', null);

  // ٩ب) notify: راوت مفاتيح الإشعارات كان بينادي forbid وهي مش في النطاق (ReferenceError بدل 403)
  ok(/\{ req, res, p, method, u, send, readBody, bad, nf, forbid \} = ctx/.test(src('notify.js')), 'notify.js: route بتستقبل forbid', null);
  ok(/NT\.route\(\{ req, res, p, method, u, send, readBody, bad, nf, forbid \}\)/.test(src('server.js')), 'server.js: بتمرّر forbid لـ notify.route', null);

  // ١٠) decrypt-backup: DZBK2 (كان بينادي zipaes.isDzbk/decryptDzbk المش موجودين)
  const dbSrc = src('decrypt-backup.js');
  ok(!/ZIP\.(isDzbk|decryptDzbk)/.test(dbSrc), 'decrypt-backup: مفيش zipaes.isDzbk/decryptDzbk', null);
  const BK = require(path.join(ROOT, 'bkcrypto.js'));
  const crypto = require('node:crypto');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const fileKey = crypto.randomBytes(32);
  const wrapped = crypto.publicEncrypt({ key: publicKey, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, fileKey);
  const payload = Buffer.from('dzbk2-round-trip-2026-12-21');
  const blob = BK.encryptKey(payload, fileKey, 'kid-1', wrapped);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz2-'));
  const inF = path.join(tmp, 'in.dzbk2'), outF = path.join(tmp, 'out.bin'), keyF = path.join(tmp, 'k.pem');
  fs.writeFileSync(inF, blob); fs.writeFileSync(keyF, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'decrypt-backup.js'), inF, outF], { env: Object.assign({}, process.env, { DZ_PRIVATE_KEY_FILE: keyF }), encoding: 'utf8' });
  const got = fs.existsSync(outF) ? fs.readFileSync(outF).toString() : null;
  ok(r.status === 0 && got === payload.toString(), 'decrypt-backup بيفك DZBK2 بالمفتاح الخاص', { status: r.status, err: (r.stderr || '').slice(0, 200), got });
  fs.rmSync(tmp, { recursive: true, force: true });

  // ١١) payplan: بوابة العربون — block افتراضي + ترحيل + استثناء مسؤول مالي (قرار محمد ٢٠٢٦-١٢-٢١)
  const PP = require(path.join(ROOT, 'payplan.js'));
  mem.prepare("INSERT INTO operations(code,status,offer,client) VALUES('OP-OLD','جاري التنفيذ','F1','CL1')").run();
  mem.prepare("INSERT INTO operations(code,status,offer,client) VALUES('OP-NEW','جديدة','F1','CL1')").run();
  mem.prepare("INSERT INTO operations(code,status,offer,client) VALUES('OP-PAID','جديدة','F1','CL1')").run();
  mem.prepare("INSERT INTO offers(code,client,status) VALUES('F1','CL1','معتمد')").run();
  ok(PP.mode() === 'block', 'payplan: الوضع الافتراضي block (قرار محمد)', PP.mode());
  // الترحيل: النقلة الشغالة وقت الترحيل بتتعلّم grandfathered
  const mig = PP.migrate({ by: 'test:backfill' });
  ok(mig.skipped === false && mig.grandfathered >= 1, 'payplan: الترحيل سجّل النقلات الشغالة', mig);
  ok(PP.isGrandfathered('OP-OLD') === true && PP.isGrandfathered('OP-NEW') === false, 'الترحيل شمل الشغالة بس', { old: PP.isGrandfathered('OP-OLD'), new: PP.isGrandfathered('OP-NEW') });
  let cs = PP.canStart('OP-OLD');
  ok(cs.ok === true && cs.grandfathered === true, 'نقلة مورّثة بتعدي في block', cs);
  cs = PP.canStart('OP-NEW');
  ok(cs.ok === false && cs.mode === 'block' && /العربون (١٠|10)٪ لسه مش مدفوع/.test(cs.why), 'نقلة جديدة من غير عربون بترفض', cs);   // 2026-12-21: الأرقام بقت لاتينية — التيست كان بيدوّر على ١٠
  PP.planFor('OP-PAID');
  mem.prepare("UPDATE dz_trip_payplan SET status='مدفوعة' WHERE op_code='OP-PAID' AND key='deposit'").run();
  cs = PP.canStart('OP-PAID');
  ok(cs.ok === true && !cs.grandfathered, 'نقلة جديدة بعربون مسجل بتعدي', cs);
  // استثناء مسؤول مالي بسبب مكتوب ≥٥ حروف
  cs = PP.canStart('OP-NEW', { actor: { id: 1, username: 'fin1', role: 'admin' }, reason: 'عربية متعاقد عليها قبل النظام' });
  ok(cs.ok === true && cs.overridden === true, 'استثناء مسؤول مالي بسبب مكتوب بيعدي', cs);
  cs = PP.canStart('OP-NEW', { actor: { id: 1, username: 'fin1', role: 'admin' }, reason: 'قصير' });
  ok(cs.ok === false, 'سبب أقل من ٥ حروف مايفتحش استثناء', cs);
  cs = PP.canStart('OP-NEW', { actor: { id: 2, username: 'ops1', role: 'operations' }, reason: 'عربية متعاقد عليها قبل النظام' });
  ok(cs.ok === false, 'غير المسؤول المالي مايفتحش استثناء', cs);
  // الأوضاع التانية لسه شغالة
  SETTINGS.payplan_gate_mode = 'warn';
  const before = PP.warnCount();
  cs = PP.canStart('OP-NEW');
  ok(cs.ok === true && cs.would_block === true && PP.warnCount() === before + 1, 'payplan warn: بيعدي وبيسجل', { cs, before, after: PP.warnCount() });
  const wrow = mem.prepare("SELECT * FROM dz_payplan_warn ORDER BY id DESC LIMIT 1").get();
  ok(wrow && wrow.op_code === 'OP-NEW' && String(wrow.party) === 'CL1', 'سطر warn فيه رقم النقلة والعميل', wrow && { op: wrow.op_code, party: wrow.party });
  SETTINGS.payplan_gate_mode = 'off';
  cs = PP.canStart('OP-NEW');
  ok(cs.ok === true && cs.mode === 'off', 'payplan off: مابيمنعش (لازم مفتاح صريح)', cs);
  SETTINGS.payplan_gate_mode = 'block';
  ok(/canStart\(String\(existing\.code\)/.test(src('server.js')), 'server.js: بوابة العربون متوصّلة في مسار تحديث النقلة', null);

  // ١٢) sessionkill: التعطيل لازم يمسح الجلسات ويلغي توكنات التحديث
  const SK = require(path.join(ROOT, 'sessionkill.js'));
  mem.prepare("INSERT INTO sessions(token,user_id,expires) VALUES('tok-1',99,'2030-01-01')").run();
  mem.prepare("INSERT INTO auth_tokens(user_id,token,expires) VALUES(99,'rt-1','2030-01-01')").run();
  const killed = SK.killAll(D, 99, 'test');
  const leftS = mem.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=99').get().c;
  const leftT = mem.prepare('SELECT COUNT(*) c FROM auth_tokens WHERE user_id=99 AND revoked_at IS NULL').get().c;   // revokeAll بيعلّم revoked_at مش بيمسح
  ok(killed.sessions === 1 && leftS === 0, 'sessionkill: الجلسات اتمسحت', { killed, leftS });
  ok(leftT === 0, 'sessionkill: توكنات التحديث اتلغت', { leftT });
  ok(/require\('\.\/sessionkill'\)\.killAll/.test(src('hrv1.js')), 'hrv1: التعطيل بينادي sessionkill', null);
  ok(/require\('\.\/sessionkill'\)\.killAll/.test(src('account-delete.js')), 'account-delete: الحذف بينادي sessionkill', null);

  // ١٣) warngate: تلات أوضاع — warn (افتراضي من ٢٥ ديسمبر) / block / off — الهدف النهائي block (بند PAYMENT-GATES-13-OF-15-WARN مفتوح)
  const WG = require(path.join(ROOT, 'warngate.js'));
  // ٢٥ ديسمبر: البوابات بقت ١٧ (زادوا finclose وofferpayterms)
  ok(WG.NAMES.length === 17 && !WG.NAMES.includes('easykash_withdraw') && WG.NAMES.includes('axleload') && WG.NAMES.includes('axleweigh') && WG.NAMES.includes('credithold') && WG.NAMES.includes('finclose') && WG.NAMES.includes('offerpayterms'), 'warngate: ١٧ بوابة (easykash_withdraw مشيلة، axleload + axleweigh + credithold + finclose + offerpayterms)', WG.NAMES);
  const HARD = ['contractgate', 'closedocs'];   // 2026-12-21: البوابتين دول HARD في warngate.js (block بالقرار) — التيست كان بيفترض إن كلهم off
  ok(WG.NAMES.every((n) => (HARD.includes(n) ? WG.mode(n) === 'block' : WG.mode(n) === 'warn')), 'warngate: الافتراضي warn لكل البوابات ما عدا بوابتين HARD (contractgate، closedocs)', WG.NAMES.filter((n) => WG.mode(n) !== 'off' && !HARD.includes(n)));
  SETTINGS.periodlock_gate_mode = 'off';   // ٢٥ ديسمبر: الافتراضي بقى warn — بنثبّت off عشان نقيس سلوكه
  let g = WG.gate('periodlock', true, '2026-01', { x: 1 });
  ok(g.ok === true && !g.would_block && WG.count('periodlock') === 0, 'warngate off: مابيسجلش ومابيمنعش', g);
  SETTINGS.periodlock_gate_mode = 'warn';
  g = WG.gate('periodlock', true, '2026-01', { x: 1 });
  ok(g.ok === true && g.would_block === true && WG.count('periodlock') === 1, 'warngate warn: بيسجل وبيعدي', { g, c: WG.count('periodlock') });
  SETTINGS.periodlock_gate_mode = 'block';
  g = WG.gate('periodlock', true, '2026-01', { x: 1 });
  ok(g.ok === false && g.mode === 'block', 'warngate block: بيمنع', g);
  g = WG.gate('periodlock', false, '2026-01', {});
  ok(g.ok === true, 'warngate: حالة مش ممنوعة بتعدي في أي وضع', g);
  SETTINGS.periodlock_gate_mode = 'off';

  // ١٤) periodlock.assertOpen: نفس السلوك القديم في off، ويسجل في warn
  mem.prepare("INSERT INTO period_locks(month,at) VALUES('2026-01','2026-02-01')").run();
  const PL = require(path.join(ROOT, 'periodlock.js'));
  ok(PL.assertOpen('2026-01-15') === true, 'periodlock off: الكتابة على شهر مقفول بتعدي زي قبل الباتش', null);
  SETTINGS.periodlock_gate_mode = 'warn';
  const c0 = WG.count('periodlock');
  ok(PL.assertOpen('2026-01-20') === true && WG.count('periodlock') === c0 + 1, 'periodlock warn: بتعدي وبتسجل', { before: c0, after: WG.count('periodlock') });
  SETTINGS.periodlock_gate_mode = 'block';
  let threw = false; try { PL.assertOpen('2026-01-20'); } catch (e) { threw = e.code === 'PERIOD_LOCKED'; }
  ok(threw, 'periodlock block: بترمي PERIOD_LOCKED', null);
  SETTINGS.periodlock_gate_mode = 'off';

  // ١٥) retentiongate: الحذف مقفول من غير المفتاح
  const RG = require(path.join(ROOT, 'retentiongate.js'));
  ok(RG.enforceOn({}) === false && RG.enforceOn({ retention_enforce: 'on' }) === true, 'retentiongate: المفتاح بيحكم', null);
  ok(/enforceOn\(D\.getSettings\(\)\)/.test(src('retention.js')), 'retention.run محمي بالمفتاح', null);

  // ١٦) تنظيف: ensureToken المش موجودة اتشالت، وmoney-audit اتوصل
  ok(!/function ensureToken/.test(src('aihq.js')), 'aihq: ensureToken اتشالت (كانت تكرار للفحص inline)', null);
  ok(!/canRequestWithdrawal/.test(src('easykash.js')), 'easykash: canRequestWithdrawal اتشالت (مسار مش موجود)', null);
  ok(/money-audit/.test(src('server.js')), 'server.js: راوت money-audit متوصل', null);
  ok(/warn-gates/.test(src('server.js')), 'server.js: راوت عدّادات warngate متوصل', null);

  // ١٧) ownerbackup: الراوت متوصل للمالك بس + التذكير بيشتغل
  ok(/owner-backup/.test(src('server.js')), 'server.js: راوت owner-backup متوصل', null);
  ok(/isOwner\(u\)\) throw forbid\('نسخة المالك/.test(src('server.js')), 'owner-backup للمالك بس', null);
  const OB = require(path.join(ROOT, 'ownerbackup.js'));
  const rem = OB.reminder(D);
  ok(rem && rem.due === true && rem.threshold_days === 30, 'ownerbackup: تذكير مستحق لما مفيش تنزيل', rem);
  ok(OB.create(D, { passphrase: 'short' }).ok === false, 'ownerbackup: كلمة سر أقل من ١٢ حرف مرفوضة', null);
  ok(/ownerbackup'\)\.reminder\(D\)/.test(src('nightly.js')), 'nightly: تذكير النسخة متوصل', null);

  // ١٨) customerowner: store على parties + راوت + بوابة warn
  const CO = require(path.join(ROOT, 'customerowner.js'));
  ok(typeof CO.partiesStore === 'function' && typeof CO.route === 'function', 'customerowner: store + route موجودين', null);
  ok(/customer-owner/.test(src('server.js')), 'server.js: راوت customer-owner متوصل', null);
  const store = CO.partiesStore(D);
  const svc = CO.createCustomerOwner({ store });
  ok(svc.ownerOf('C-1') === null, 'عميل جديد من غير مالك', null);
  const asg = svc.assign('C-1', 'PART-9', { by: 'admin1' });
  ok(asg.changed === true && svc.ownerOf('C-1') === 'PART-9', 'تعيين مالك للعميل بيشتغل على الجدول', asg);
  ok(svc.requireOwner('C-1') === 'PART-9', 'requireOwner بترجّع المالك', null);
  let coErr = null; try { svc.requireOwner('C-2'); } catch (e) { coErr = e && e.code; }
  ok(coErr === 'NO_OWNER', 'requireOwner بترمي NO_OWNER لعميل بلا مالك', coErr);
  SETTINGS.customerowner_gate_mode = 'warn';
  const cw0 = WG.count('customerowner');
  const gco = WG.gate('customerowner', true, 'C-2', { type: 'عميل مباشر' });
  ok(gco.ok === true && gco.would_block === true && WG.count('customerowner') === cw0 + 1, 'customerowner warn: بيسجل وبيعدي', { gco, c: WG.count('customerowner') });
  SETTINGS.customerowner_gate_mode = 'off';

  // ١٩) axleload: الحدود من الإعدادات + الافتراضي للعربية بلا تكوين (تحذير مش رفض)
  const AX = require(path.join(ROOT, 'axleload.js'));
  ok(typeof AX.defaultCfg === 'function' && AX.defaultCfg() === null, 'axleload: مفيش افتراضي = نفس السلوك القديم', null);
  SETTINGS.axle_default_limit_ton = '40';
  SETTINGS.axle_allow_pct = '25';
  const dc = AX.defaultCfg();
  ok(dc && dc.effective_tons === 40 && dc.default_source === 'settings', 'axleload: الحد الافتراضي من الإعدادات', dc);
  mem.prepare("INSERT INTO trucks(code,head_plate,is_test) VALUES('T-NOCFG','ط ن ١','0')").run();
  mem.prepare("INSERT INTO operations(code,status,truck) VALUES('OP-AX','جاري التنفيذ','T-NOCFG')").run();
  const g1 = AX.gateOp({ code: 'OP-AX', truck: 'T-NOCFG', tons: 50 }, { username: 'ops1' }, (m) => Object.assign(new Error(m), { status: 400 }));
  ok(g1 && g1.band !== 'block' && g1.limit_source === 'settings', 'عربية بلا تكوين: الحد الافتراضي — تحذير مش رفض', g1 && { band: g1.band, limit: g1.limit, src: g1.limit_source });
  const _axAudit = (() => { try { return mem.prepare("SELECT count(*) c FROM audit WHERE action='axle_default_limit_warn'").get().c; } catch (e) { return -1; } })();
  ok(_axAudit > 0, 'عربية على الحد الافتراضي: تحذير متسجل في التدقيق (مش رفض)', _axAudit);
  ok(AX.PARAMS.allow_pct.source === 'settings:axle_allow_pct' && AX.PARAMS.allow_pct.value === 25, 'حدود axleload بتتقرا من الإعدادات', AX.PARAMS.allow_pct);
  const _mx = AX.meta();
  ok(_mx && _mx.default_limit_ton === 40 && (_mx.trucks_using_default || []).some((t) => t.code === 'T-NOCFG'), 'شاشة axle-configs بتطلّع الافتراضي وقائمة العربيات اللي عليه', { dl: _mx && _mx.default_limit_ton, n: _mx && _mx.trucks_using_default_count });
  SETTINGS.axle_default_limit_ton = '';
  SETTINGS.axle_allow_pct = '';
  const g2 = AX.gateOp({ code: 'OP-AX', truck: 'T-NOCFG', tons: 50 }, { username: 'ops1' }, () => { });
  ok(g2 === null, 'من غير افتراضي: البوابة مابتحكمش (زي قبل الباتش)', g2);

  // ٢٠) الاشتقاق من عدد المحاور بقواعد هيئة الطرق والكباري (٧ + ١٣/٢٠/٣٠) — والإعداد يغلب، واللي بلا عدد محاور يبقى بلا حد
  SETTINGS.axle_default_limit_ton = ''; SETTINGS.axle_allow_pct = '';
  ok(AX.derivedLimitTons({ axles: 2 }).tons === 20, 'اشتقاق: ٢ محور = ٧ + ١٣ = ٢٠ طن', AX.derivedLimitTons({ axles: 2 }));
  ok(AX.derivedLimitTons({ axles: 3 }).tons === 27, 'اشتقاق: ٣ محاور = ٧ + ٢٠ = ٢٧ طن', AX.derivedLimitTons({ axles: 3 }));
  ok(AX.derivedLimitTons({ axles: 4 }).tons === 37, 'اشتقاق: ٤ محاور = ٧ + ٣٠ = ٣٧ طن', AX.derivedLimitTons({ axles: 4 }));
  ok(AX.derivedLimitTons({ axles: null }) === null && AX.derivedLimitTons({}) === null, 'عدد المحاور مش مسجل = مفيش حد (مفيش تخمين)', AX.derivedLimitTons({ axles: null }));
  ok(AX.derivedLimitTons({ axles: 7 }) === null, 'تركيبة مش من قواعد الهيئة = مفيش حد', AX.derivedLimitTons({ axles: 7 }));
  mem.prepare("INSERT INTO trucks(code,head_plate,is_test,axles) VALUES('T-2AX','ط ن ٢','0',2)").run();
  const g3 = AX.gateOp({ code: 'OP-AX', truck: 'T-2AX', tons: 26 }, { username: 'ops1' }, () => { });
  ok(g3 && g3.limit_source === 'derived' && g3.limit === 20 && g3.band !== 'block', 'عربية ٢ محور بلا تكوين: حد مشتق ٢٠ طن — تحذير مش رفض', g3 && { lim: g3.limit, src: g3.limit_source, band: g3.band });
  SETTINGS.axle_default_limit_ton = '40';
  const g4 = AX.gateOp({ code: 'OP-AX', truck: 'T-2AX', tons: 26 }, { username: 'ops1' }, () => { });
  ok(g4 && g4.limit_source === 'settings' && g4.limit === 40, 'إعداد المالك يغلب الاشتقاق', g4 && { lim: g4.limit, src: g4.limit_source });
  SETTINGS.axle_default_limit_ton = '';
  const _mx2 = AX.meta();
  const _row2 = (_mx2.trucks_using_default || []).find((t) => t.code === 'T-2AX');
  const _rowN = (_mx2.trucks_using_default || []).find((t) => t.code === 'T-NOCFG');
  ok(_row2 && _row2.limit_ton === 20 && _row2.limit_source === 'derived', 'الشاشة بتطلّع الحد المشتق لكل عربية', _row2);
  ok(_rowN && _rowN.limit_source === 'none' && _rowN.limit_ton === null, 'عربية بلا عدد محاور: الشاشة بتقول مفيش حد', _rowN);
  const _axAud2 = (() => { try { return mem.prepare("SELECT count(*) c FROM audit WHERE action='axle_default_limit_warn'").get().c; } catch (e) { return -1; } })();
  ok(_axAud2 > 0, 'الاشتقاق بيتسجل تحذير في التدقيق', _axAud2);

  // ٢١) sessionkill: حذف/تعطيل حساب يلغي الجلسات وتوكنات التحديث (بند ٤٧٩) + moneyaudit متوصل
  const SKIL2 = require(path.join(ROOT, 'sessionkill.js'));
  mem.prepare("INSERT INTO users(id,username,role,active) VALUES(77,'staff77','operations',1)").run();
  mem.prepare("INSERT INTO sessions(token,user_id,expires) VALUES('TK-A',77,'2030-01-01')").run();
  mem.prepare("INSERT INTO sessions(token,user_id,expires) VALUES('TK-B',77,'2030-01-01')").run();
  try { mem.prepare("INSERT INTO auth_tokens(user_id,token,hash,kind,expires,revoked_at) VALUES(77,'RT-1','H1','refresh','2030-01-01',NULL)").run(); } catch (e) { ok(false, 'جدول auth_tokens جاهز', e.message); }
  const _k = SKIL2.killAll(D, 77, 'unit_test');
  ok(_k && _k.sessions === 2, 'sessionkill: الجلستين اتلغوا', _k);
  const _left = mem.prepare('SELECT count(*) c FROM sessions WHERE user_id=77').get().c;
  ok(_left === 0, 'sessionkill: مفيش جلسة باقية', _left);
  const _tok = mem.prepare('SELECT revoked_at FROM auth_tokens WHERE user_id=77').all();
  ok(_tok.length > 0 && _tok.every((r) => r.revoked_at != null), 'sessionkill: توكنات التحديث اتلغت', _tok);
  const _skAud = mem.prepare("SELECT count(*) c FROM audit WHERE action='session_kill'").get().c;
  ok(_skAud > 0, 'sessionkill: الإلغاء متسجل في التدقيق', _skAud);
  const _srv = src('server.js');
  ok(/sessionkill'\)\.killAll\(D, t\.id, 'staff_deactivated'\)/.test(_srv), 'تعطيل حساب موظف بيلغي الجلسات والتوكنات', null);
  ok(/sessionkill'\)\.killAll\(D, t\.id, 'password_change'\)/.test(_srv), 'تغيير كلمة السر بيلغي توكنات التحديث', null);
  // ٢٢ ديسمبر (تصحيح): البند ده ماكانش في maintenance.js — الملف عمره ما كان في الريبو ولا في تاريخه
  // (`git log --all -- maintenance.js` فاضي)، فالفحص القديم كان بيدوّر على ملف مش موجود ويوقع بـENOENT.
  // البند نفسه اتبنى في ops/testdata-purge.js، والفحص هنا **بيشغّله فعلًا** على قاعدة مؤقتة — مش بيقري مصدره.
  {
    const PURGE_MOD = require(path.join(ROOT, 'ops', 'testdata-purge.js'));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'purge-audit-'));
    const pdb = path.join(tmp, 'app.db');
    const pdb2 = path.join(tmp, 'app2.db');
    const mk = (file) => {
      const d = new DatabaseSync(file);
      d.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, role TEXT, active INTEGER DEFAULT 1);
        CREATE TABLE sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires TEXT);
        CREATE TABLE auth_tokens(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, token TEXT, kind TEXT, revoked_at TEXT);
        CREATE TABLE operations(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT);
        CREATE TABLE tasks(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT);
        CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT);`);
      d.prepare("INSERT INTO users(username,role) VALUES('c1','portal'),('d1','driver'),('s1','operations')").run();
      d.prepare("INSERT INTO sessions(token,user_id,expires) VALUES('TK1',1,'2030-01-01'),('TK2',2,'2030-01-01')").run();
      d.prepare("INSERT INTO auth_tokens(user_id,token,kind) VALUES(1,'RT1','refresh')").run();
      d.prepare("INSERT INTO operations(code,client) VALUES('OP-1','c1')").run();
      d.prepare("INSERT INTO tasks(code) VALUES('TASK-1')").run();
      d.prepare("INSERT INTO settings(k,v) VALUES('site_mode','live')").run();
      d.close();
    };
    mk(pdb); mk(pdb2);

    // (أ) dry: مفيش أي مسح
    const d1 = new DatabaseSync(pdb);
    const dry = PURGE_MOD.run({ db: d1, abs: pdb, apply: false });
    const u1 = Number(d1.prepare('SELECT COUNT(*) c FROM users').get().c);
    const s1 = Number(d1.prepare('SELECT COUNT(*) c FROM sessions').get().c);
    d1.close();
    ok(dry.mode === 'dry' && u1 === 3 && s1 === 2, 'تنضيف البيانات التجريبية: dry-run مابيمسحش حاجة', { mode: dry.mode, users: u1, sessions: s1 });

    // (ب) الـCLI من غير --apply = dry (الافتراضي الآمن، مش بالكلام — بأمر حقيقي)
    const cliDry = cp.spawnSync(process.execPath, [path.join(ROOT, 'ops', 'testdata-purge.js'), pdb2], { encoding: 'utf8' });
    const d2 = new DatabaseSync(pdb2);
    const u2 = Number(d2.prepare('SELECT COUNT(*) c FROM users').get().c);
    d2.close();
    ok(cliDry.status === 0 && u2 === 3 && /dry/i.test(String(cliDry.stdout || '')), 'تنضيف البيانات التجريبية: CLI من غير --apply = dry', { status: cliDry.status, users: u2 });

    // (ج) apply: حسابات البوابة والسواقين بتتمسح، والموظف والمهام والإعدادات بتفضل، ومفيش جلسة يتيمة
    const d3 = new DatabaseSync(pdb);
    const app = PURGE_MOD.run({ db: d3, abs: pdb, apply: true });
    const usersLeft = d3.prepare('SELECT username FROM users ORDER BY id').all().map((r) => r.username);
    const orphanSessions = Number(d3.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id NOT IN (SELECT id FROM users)').get().c);
    const orphanTokens = Number(d3.prepare('SELECT COUNT(*) c FROM auth_tokens WHERE user_id NOT IN (SELECT id FROM users)').get().c);
    const tasksLeft = Number(d3.prepare('SELECT COUNT(*) c FROM tasks').get().c);
    const settingsLeft = Number(d3.prepare('SELECT COUNT(*) c FROM settings').get().c);
    d3.close();
    ok(usersLeft.join(',') === 's1', 'تنضيف البيانات التجريبية: حسابات البوابة والسواقين اتمسحت والموظف فضل', usersLeft);
    ok(orphanSessions === 0 && orphanTokens === 0, 'تنضيف البيانات التجريبية: مفيش جلسة ولا توكن يتيم بعد مسح الحساب', { orphanSessions, orphanTokens });
    ok(tasksLeft === 1 && settingsLeft === 1, 'تنضيف البيانات التجريبية: المهام والإعدادات ما اتمسحوش', { tasksLeft, settingsLeft });
    ok(!!(app.backup && app.backup.integrity === 'ok' && fs.existsSync(app.backup.file) && fs.statSync(app.backup.file).size > 0), 'تنضيف البيانات التجريبية: نسخة احتياطية متحققة قبل أي مسح', app.backup && { bytes: app.backup.bytes, integrity: app.backup.integrity });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  ok(/require\('\.\/moneyaudit'\)\.route\(/.test(_srv), 'moneyaudit متوصل على راوت money-audit', null);
  const MA = require(path.join(ROOT, 'moneyaudit.js'));
  const _scan = MA.scan({ R: { operations: [], ledger: [] } }, {});
  ok(_scan && Array.isArray(_scan.checks) && _scan.checks.length > 0 && _scan.checks.every((x) => x.key && typeof x.count === 'number'), 'moneyaudit.scan بيرجّع فحوص بأعداد', _scan && (_scan.checks || []).length);

  // ٢٢) توصيل بوابات الحمولة: off = صفر تغيير · warn = تحذير وتسجيل · block = منع · ومفتاحين منفصلين
  SETTINGS.axle_default_limit_ton = '40';
  AX.ensure();
  const _cfg0 = AX.all()[0];
  mem.prepare("UPDATE trucks SET axle_config=?, empty_kg=15000, gross_kg=40000 WHERE code='T-2AX'").run(_cfg0.code);
  const _lim0 = Number(_cfg0.effective_tons != null ? _cfg0.effective_tons : _cfg0.printed_tons);
  let _threw = null;
  try { AX.gateOp({ code: 'OP-AX', truck: 'T-2AX', tons: Math.round(_lim0 * 2) }, { username: 'ops1' }, (m) => Object.assign(new Error(m), { status: 400 })); } catch (e) { _threw = e; }
  ok(_threw && _threw.status === 400, 'block: البوابة بتمنع (السلوك الأصلي)', _threw && _threw.message);
  const _warnRes = AX.gateOp({ code: 'OP-AX', truck: 'T-2AX', tons: Math.round(_lim0 * 2) }, { username: 'ops1' }, (m) => Object.assign(new Error(m), { status: 400 }), { warn: true });
  ok(_warnRes && _warnRes.band === 'fine' && _warnRes.would_block === true, 'warn: بتحذّر وتعدّي، مش بتمنع', _warnRes && { band: _warnRes.band, wb: _warnRes.would_block });
  const _wq = (() => { try { return mem.prepare("SELECT count(*) c FROM dz_axleload_warn").get().c; } catch (e) { return -1; } })();
  ok(_wq > 0, 'warn: الحالة اللي كانت هتترفض متسجلة في جدول التحذيرات', _wq);
  const _srv2 = src('server.js');
  ok(/require\('\.\/warngate'\)\.mode\('axleload'\)/.test(_srv2) && /require\('\.\/warngate'\)\.mode\('axleweigh'\)/.test(_srv2), 'المفتاحين منفصلين على مسار النقلة', null);
  ok(/if \(_gm !== 'off'/.test(_srv2) && /if \(_wm !== 'off'/.test(_srv2), 'off = البوابة مش بتتنادى خالص', null);
  ok(require(path.join(ROOT, 'warngate.js')).NAMES.includes('axleweigh'), 'axleweigh بورت في قايمة البوابات', null);
  ok(require(path.join(ROOT, 'warngate.js')).mode('axleload') === 'warn' && require(path.join(ROOT, 'warngate.js')).mode('axleweigh') === 'warn', 'الوضع الافتراضي warn للاتنين (الهدف block)', null);

  // ٢٣) adminpw: المالك وحده · كلمة سر مولّدة ومابتظهرش · قتل الجلسات · تدقيق كامل بالـIP · ممنوع على المالك
  const APW = require(path.join(ROOT, 'adminpw.js'));
  ok(typeof APW.route === 'function' && typeof APW.genTempPw === 'function', 'adminpw: الراوت والمولّد موجودين', typeof APW.route);
  const _p1 = APW.genTempPw(), _p2 = APW.genTempPw();
  ok(_p1.length >= 16 && _p1 !== _p2 && /^[A-Za-z0-9]+!$/.test(_p1), 'adminpw: كلمة سر مؤقتة عشوائية ١٦+ حرف', _p1.length);
  const _apwSrc = src('adminpw.js');
  ok(/if \(!u \|\| !isOwnerUser\(u\)\)/.test(_apwSrc), 'adminpw: المالك وحده (الأدمن ممنوع)', null);
  ok(!/name="password"/.test(_apwSrc), 'adminpw: مفيش خانة كلمة سر جديدة للمالك', null);
  ok(/genTempPw\(\)/.test(_apwSrc) && /must_change=1/.test(_apwSrc), 'adminpw: الكلمة بتتولّد والنظام بيجبر التغيير أول دخول', null);
  ok(/sessionkill'\)\.killAll\(D, t\.id/.test(_apwSrc), 'adminpw: كل الجلسات والتوكنات بتتقفل فورًا', null);
  ok(/ip: ip/.test(_apwSrc) && /target_role/.test(_apwSrc) && /sessions_killed/.test(_apwSrc), 'adminpw: التدقيق فيه مين ولمين وامتى ومن أي IP', null);
  ok(/isOwner\(t\) \|\| LOCKED/.test(_apwSrc), 'adminpw: ممنوع على حساب المالك نفسه (رفض صريح)', null);
  ok(/require\('\.\/adminpw'\)\.route\(/.test(src('server.js')), 'adminpw: الراوت مركّب على /admin/password', null);

  // ٢٤) credit-holds: محرك حجز الائتمان متوصل خلف وضع off — وبيشتغل لما يتفتح
  const CH = require(path.join(ROOT, 'credit-holds.js'));
  ok(typeof CH.insert === 'function' && typeof CH.beforeOfferChange === 'function' && typeof CH.sweepAll === 'function', 'credit-holds: المحرك موجود بدواله', null);
  const _pa = src('public-api.js');
  ok(/mode\('credithold'\)/.test(_pa) && /CH\.insert\(\{ offer: offerCode/.test(_pa), 'credit-holds: متوصل على إنشاء شحنة API', null);
  ok(/if \(_chm === 'block'\) throw new HttpErr\(402/.test(_pa), 'credit-holds: block بيرفض ب٤٠٢، وغير كده بيسجل بس', null);
  ok(/CH2\.beforeOfferChange\(_h2, existing, out/.test(src('server.js')), 'credit-holds: تغيير عرض API بيتحاسب عليه', null);
  ok(/credit-holds'\)\.sweepAll\(\)/.test(src('nightly.js')), 'credit-holds: الكنس الليلي للحجوزات المنتهية', null);
  CH.ensure();
  mem.prepare("INSERT INTO offers(code,status,client,market,is_test) VALUES('OF-CH','تم الاتفاق','P1','EGP','0')").run();
  const _ofRow = mem.prepare("SELECT * FROM offers WHERE code='OF-CH'").get();
  let _chErr = null;
  try { CH.insert({ offer: 'OF-CH', party: 'P1', amount: 0, pickup: '2030-01-01', createdAt: D.now(), settings: SETTINGS }, 'unit'); } catch (e) { _chErr = e; }
  ok(!_chErr, 'credit-holds: حجز بقيمة صفر بيتسجل من غير مشاكل', _chErr && _chErr.message);
  const _hold = mem.prepare("SELECT * FROM api_credit_holds WHERE offer='OF-CH'").get();
  ok(_hold && _hold.party === 'P1', 'credit-holds: الحجز اتكتب في الجدول', _hold && _hold.party);

  // ٢٥) استرجاع حساب المالك: أكواد مطبوعة + إيميل احتياطي + ممنوع SMS + ٢٤ ساعة تأخير + كل محاولة متسجلة
  const OR = require(path.join(ROOT, 'ownerrecovery.js'));
  OR.ensure();
  mem.prepare("INSERT INTO users(id,username,role,active) VALUES(4,'elhadidi','admin',1)").run();
  const _codes = OR.genCodes('elhadidi');
  ok(_codes.ok && _codes.codes.length === 10 && _codes.codes.every((c) => /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(c)), 'استرجاع: ١٠ أكواد بصيغة مطبوعة', _codes.codes.length);
  const _stored = mem.prepare('SELECT code_hash FROM owner_recovery_codes').all().map((r) => r.code_hash);
  ok(_stored.length === 10 && !_stored.some((h) => _codes.codes.includes(h)), 'استرجاع: الأكواد متخزنة hash مش نص صريح', _stored.length);
  const _t0 = Date.now();
  const _sms = OR.start({ method: 'sms', code: _codes.codes[0], ip: '1.1.1.1', now: _t0 });
  ok(_sms.ok === false && /SMS/.test(_sms.error), 'استرجاع: SMS لوحده مرفوض صريح', _sms.error);
  const _bad = OR.start({ code: 'ZZZZ-ZZZZ', ip: '1.1.1.2', now: _t0 });
  ok(_bad.ok === false, 'استرجاع: كود غلط مرفوض', _bad.error);
  const _rq = OR.start({ code: _codes.codes[0], ip: '1.1.1.3', now: _t0 });
  ok(_rq.ok && _rq.request > 0 && Math.round((new Date(_rq.activate_at).getTime() - _t0) / 3600000) === 24, 'استرجاع: الطلب مفتوح والتفعيل بعد ٢٤ ساعة', _rq.activate_at);
  const _early = OR.finish({ request: _rq.request, code: _codes.codes[1], password: 'Str0ngPassphrase!2026', ip: '1.1.1.3', now: _t0 + 3600 * 1000 });
  ok(_early.ok === false && /لسه بدري/.test(_early.error), 'استرجاع: مفيش تفعيل قبل الـ٢٤ ساعة', _early.error);
  const _reuse = OR.start({ code: _codes.codes[0], ip: '1.1.1.4', now: _t0 });
  ok(_reuse.ok === false, 'استرجاع: الكود المستخدم مابيتعادش', _reuse.error);
  mem.prepare("INSERT INTO sessions(token,user_id,expires) VALUES('RT-1',4,'2030-01-01')").run();
  const _done = OR.finish({ request: _rq.request, code: _codes.codes[1], password: 'Str0ngPassphrase!2026', ip: '1.1.1.3', now: _t0 + 25 * 3600 * 1000 });
  ok(_done.ok && _done.owner === 'elhadidi', 'استرجاع: التفعيل بعد ٢٤ ساعة بكود تاني', _done && (_done.error || _done.owner));
  ok(mem.prepare('SELECT count(*) c FROM sessions WHERE user_id=4').get().c === 0, 'استرجاع: كل جلسات المالك اتقفلت بعد التفعيل', null);
  const _st2 = OR.status();
  ok(_st2.codes_remaining === 8 && _st2.sms_allowed === false, 'استرجاع: الأكواد المتبقية والحالة', _st2.codes_remaining);
  const _orAudit = mem.prepare("SELECT count(*) c FROM audit WHERE entity='owner_recovery'").get().c;
  ok(_orAudit >= 4, 'استرجاع: كل محاولة متسجلة (نجحت أو فشلت)', _orAudit);
  const _be = OR.setBackupEmail('owner@example.com', 'elhadidi');
  ok(_be.ok && _be.email === 'owner@example.com' && OR.backupEmail() && OR.backupEmail().verified === false, 'استرجاع: إيميل احتياطي مسجل ومحتاج تأكيد', _be.email);
  ok(OR.setBackupEmail('not-an-email', 'elhadidi').ok === false, 'استرجاع: إيميل غلط مرفوض', null);

  // ٢٦) retentiongate: الحذف التلقائي مقفول دايمًا، واليدوي بموافقة المالك وسبب ونسخة احتياطية
  const RG2 = require(path.join(ROOT, 'retentiongate.js'));
  ok(RG2.enforceOn({}) === false && RG2.enforceOn({ retention_enforce: 'on' }) === true, 'احتفاظ: المفتاح التلقائي زي ما هو', null);
  mem.exec("CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT)");
  mem.prepare("INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES('elhadidi','owner','system','2026-12-21')").run();
  const _d1 = RG2.manualAllowed({ actor: { username: 'acc1', role: 'operations' }, reason: 'طلب صاحب البيانات', backup_ok: true });
  ok(_d1.ok === false && _d1.why.includes('مش المالك'), 'احتفاظ: غير المالك ممنوع من الحذف اليدوي', _d1.why);
  const _d2 = RG2.manualAllowed({ actor: { username: 'elhadidi', role: 'admin' }, reason: 'قصير', backup_ok: true });
  ok(_d2.ok === false, 'احتفاظ: سبب قصير مرفوض', _d2.why);
  const _d3 = RG2.manualAllowed({ actor: { username: 'elhadidi', role: 'admin' }, reason: 'طلب صاحب البيانات بالحذف', backup_ok: false });
  ok(_d3.ok === false, 'احتفاظ: من غير نسخة احتياطية حديثة مرفوض', _d3.why);
  const _d4 = RG2.manualAllowed({ actor: { username: 'elhadidi', role: 'admin' }, reason: 'طلب صاحب البيانات بالحذف', backup_ok: true });
  ok(_d4.ok === true, 'احتفاظ: مالك + سبب + نسخة = مسموح', _d4.why);
  const _retSrc = src('retention.js');
  ok(/function run\(manual\)/.test(_retSrc) && /الحذف التلقائي مقفول/.test(_retSrc), 'احتفاظ: run بيقبل المسار اليدوي بس', null);

  console.log(fails ? '\nFAILED ' + fails : '\nOK audit-20261221 all checks');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack || e)); process.exit(1); });
