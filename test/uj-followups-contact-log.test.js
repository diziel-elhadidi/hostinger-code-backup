'use strict';
// ============================================================================
// UJ-FU-01/02/03 — سجل التواصل والمتابعة
//   كل تواصل بيتسجل (النوع · النتيجة · الموعد الجاي · مين عمله) · التذكير بيطلع
//   في وقته · الفايت بيتصعّد لمدير التشغيل · العميل بيشوف سجل التواصل بتاعه بس.
//   node test/uj-followups-contact-log.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-fu-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const FU = require(path.join(ROOT, 'followups'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

// جدول المتابعات بيتعمل بـfollowups-migrate — بنعمله هنا بنفس الأعمدة
db.exec(`CREATE TABLE IF NOT EXISTS followups (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, party TEXT, owner TEXT, last_action TEXT, last_action_at TEXT, next_step TEXT, due_date TEXT, status TEXT, evidence TEXT, created_at TEXT, updated_at TEXT)`);
FU.ensureLog();

const h = D.hashPw('pw');
const mkUser = (name, role, party, employee) => Number(db.prepare('INSERT INTO users(username,name,role,party,employee,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,?,1,0)').run(name, name, role, party || null, employee || null, h.salt, h.hash).lastInsertRowid);
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-F1','عميل متابعة','عميل مباشر','نشط','معتمد')").run();
const uOps = mkUser('opsfu', 'ops_mgr');
const uOwner = mkUser('ownfu', 'operations', null, 'EMP-FU');
const uClient = mkUser('clfu', 'portal', 'CL-F1');
const uOtherClient = mkUser('clfu2', 'portal', 'CL-F1');

const today = new Date().toISOString().slice(0, 10);
const ins = db.prepare('INSERT INTO followups(title,party,owner,status,due_date,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run('متابعة عرض سعر CL-F1', 'CL-F1', 'ownfu', 'مفتوح', today, D.now(), D.now());
const fid = Number(ins.lastInsertRowid);

// ---------- ١) تسجيل تواصل كامل ----------
const r1 = FU.addLog({ username: 'opsfu' }, fid, { kind: 'واتساب', result: 'وعد بالرد بكرة', note: 'قال هيشوف السعر', next_at: '2026-12-24', next_step: 'أتابع الرد' }, (m) => { const e = new Error(m); e.status = 400; return e; });
ok(r1 && r1.ok, 'التواصل اتسجل', JSON.stringify(r1 && r1.ok));
const row = db.prepare('SELECT * FROM followups WHERE id=?').get(fid);
ok(/واتساب/.test(String(row.last_action || '')), 'آخر إجراء اتحدّث بنوع التواصل', row.last_action);
ok(row.due_date === '2026-12-24', 'الموعد الجاي اتحدّث', row.due_date);
ok(row.next_step === 'أتابع الرد', 'الخطوة الجاية اتسجلت', row.next_step);
const log = FU.logRows(fid, 10);
ok(log.length === 1 && log[0].kind === 'واتساب' && log[0].by_user === 'opsfu', 'السجل فيه النوع ومين عمله', JSON.stringify(log.map((x) => [x.kind, x.by_user])));
ok(log[0].next_at === '2026-12-24' && log[0].result === 'وعد بالرد بكرة', 'السجل فيه النتيجة والموعد الجاي', JSON.stringify([log[0].result, log[0].next_at]));

// ---------- ٢) رفض نوع تواصل غير معروف ----------
let badKind = false;
try { FU.addLog({ username: 'opsfu' }, fid, { kind: 'تليفون أرضي', result: 'x' }, (m) => { const e = new Error(m); e.status = 400; return e; }); } catch (e) { badKind = true; }
ok(badKind, 'نوع تواصل غير معروف بيترفض');

// ---------- ٣) التذكير في وقته ----------
db.prepare('UPDATE followups SET due_date=?, reminded_at=NULL WHERE id=?').run(today, fid);
const sw1 = FU.sweep(today + 'T09:00:00Z');
ok(sw1.ok && sw1.reminded >= 1, 'السويب لقط بند مستحق النهارده', JSON.stringify(sw1));
const nOwner = db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uOwner);
ok(nOwner.length === 1 && /مستحقة/.test(String(nOwner[0].title || '')), 'صاحب البند وصله تذكير', JSON.stringify(nOwner.map((x) => x.title)));
ok(nOwner[0] && String(nOwner[0].url || '').includes('followups'), 'التذكير بيفتح شاشة المتابعات', nOwner[0] && nOwner[0].url);
const sw1b = FU.sweep(today + 'T10:00:00Z');
ok(sw1b.reminded === 0, 'التذكير مابيتكررش في نفس اليوم', sw1b.reminded);

// ---------- ٤) الفايت بيتصعّد ----------
db.prepare('UPDATE followups SET due_date=?, escalated_at=NULL, status=? WHERE id=?').run('2026-12-18', 'مفتوح', fid);
const sw2 = FU.sweep('2026-12-22T09:00:00Z');
ok(sw2.ok && sw2.escalated >= 1, 'البند الفايت اتصعّد', JSON.stringify(sw2));
const nOps = db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uOps);
ok(nOps.length === 1 && /فات ميعادها/.test(String(nOps[0].title || '')), 'مدير التشغيل وصله تصعيد', JSON.stringify(nOps.map((x) => x.title)));
const after = db.prepare('SELECT * FROM followups WHERE id=?').get(fid);
ok(!!after.escalated_at, 'التصعيد متسجل على البند', after.escalated_at);
ok(after.status === 'متعطل', 'حالة البند بقت «متعطل»', after.status);

// ---------- ٥) العميل بيشوف سجل التواصل بتاعه بس ----------
const mineC = FU.mine({ id: uClient, role: 'portal', party: 'CL-F1' });
ok(mineC.rows.length === 1 && mineC.rows[0].id === fid, 'العميل شايف بند متابعته', JSON.stringify(mineC.rows.map((r) => r.id)));
ok(mineC.rows[0].log.length === 1 && mineC.rows[0].log[0].kind === 'واتساب', 'العميل شايف سجل التواصل كامل', JSON.stringify(mineC.rows[0].log.map((l) => l.kind)));
const mineOps = FU.mine({ id: uOps, role: 'ops_mgr', party: null });
ok(mineOps.rows.length === 0, 'حساب الإدارة ما بياخدش «سجل تواصل» من مسار العميل', mineOps.rows.length);
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-F2','عميل تاني','عميل مباشر','نشط','معتمد')").run();
const uClient2 = mkUser('clfu3', 'portal', 'CL-F2');
ok(FU.mine({ id: uClient2, role: 'portal', party: 'CL-F2' }).rows.length === 0, 'عميل تاني ما بيشوفش متابعات غيره', 0);

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
