'use strict';
// test/instinct-audit-20261221.test.js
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
CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, role TEXT, party TEXT, perms TEXT, active INTEGER DEFAULT 1,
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
CREATE TABLE operations (id INTEGER PRIMARY KEY, code TEXT, status TEXT, driver TEXT, client TEXT, supplier TEXT, offer TEXT, is_test TEXT);
CREATE TABLE offers (id INTEGER PRIMARY KEY, code TEXT, status TEXT, client TEXT, market TEXT, is_test TEXT);
CREATE TABLE parties (id INTEGER PRIMARY KEY, code TEXT, name TEXT, type TEXT, status TEXT, is_test TEXT);
CREATE TABLE audit (id INTEGER PRIMARY KEY, username TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT, at TEXT);
CREATE TABLE attachments (id INTEGER PRIMARY KEY, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, data TEXT, at TEXT);
CREATE TABLE tasks (id INTEGER PRIMARY KEY, code TEXT, status TEXT, created_by TEXT);
CREATE TABLE trucks (id INTEGER PRIMARY KEY, code TEXT, head_plate TEXT, type TEXT, is_test TEXT);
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
  setSetting() { }, bump() { }, audit() { }, tx(fn) { return fn(); },
  noTest: () => '', hashPw: () => ({ salt: 's', hash: 'h' }), checkPw: () => true,
  insert: () => 'X1', update() { }, getRow: () => null, entities: {}, MAN: {},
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
  ok(/require\('\.\/links'\)\.managedTrucksOf/.test(agentSrc), 'agent.js: بينادي links.managedTrucksOf', null);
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
  ok(!/D\.th\(/.test(serverSrc), 'server.js: مفيش D.th (دالة مش موجودة في db.js)', (serverSrc.match(/D\.th\(/g) || []).length);
  ok(/sessions WHERE token=\?\'\)\.get\(t\)/.test(serverSrc), 'server.js: sessWhy بتقرا التوكن الخام', null);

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
  ok(cs.ok === false && cs.mode === 'block' && /العربون ١٠٪ لسه مش مدفوع/.test(cs.why), 'نقلة جديدة من غير عربون بترفض', cs);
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

  // ١٣) warngate: تلات أوضاع — off (افتراضي) / warn / block، ومفيش تغيير سلوك في off
  const WG = require(path.join(ROOT, 'warngate.js'));
  ok(WG.NAMES.length === 13 && !WG.NAMES.includes('easykash_withdraw'), 'warngate: ١٣ بوابة (easykash_withdraw اتشالت)', WG.NAMES);
  ok(WG.NAMES.every((n) => WG.mode(n) === 'off'), 'warngate: الافتراضي off لكل البوابات', WG.NAMES.filter((n) => WG.mode(n) !== 'off'));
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

  console.log(fails ? '\nFAILED ' + fails : '\nOK audit-20261221 all checks');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack || e)); process.exit(1); });
