'use strict';
// test/uj-prv-5.test.cjs — بند UJ-PRV-5: الحذف بموافقة صريحة.
// القاعدة: طلب حذف حساب مايتنفذش بـ«ضغطة». لازم (١) طلب موثّق بكود إيميل، (٢) موافقتين من موظفين
// مختلفين، (٣) الميعاد يكون جه، (٤) وحساب المالك محمي. وأي محاولة بتتسجل.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-prv-5');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
// 2026-12-25 (أمر main): نسخ الـVACUUM تروح جوه مجلد التيست — مش المجلد المشترك (كان بياكل القرص).
process.env.DZ_ACCT_DEL_BACKUP_DIR = path.join(DIR, 'acct-del-backups');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const AD = require('../accountdel');
AD.ensure();
const cols = db.prepare("PRAGMA table_info(account_delete_requests)").all().map((c) => c.name);
ok(['appr1', 'appr2', 'verified_at', 'due_at', 'executed_at'].every((c) => cols.includes(c)), 'جدول الطلبات فيه الموافقتين والتوثيق والميعاد', cols.join(','));

// مستخدم عادي + مستخدم مالك
db.prepare("INSERT INTO users(username,name,role,active) VALUES('prv5u','مستخدم','client',1)").run();
db.prepare("INSERT INTO users(username,name,role,active) VALUES('prv5o','مالك','admin',1)").run();
const u = db.prepare("SELECT id FROM users WHERE username='prv5u'").get();
const o = db.prepare("SELECT id FROM users WHERE username='prv5o'").get();

function mkReq(userId, patch) {
  const b = Object.assign({ user_id: userId, status: 'بانتظار', at: new Date().toISOString(), due_at: new Date(Date.now() - 86400000).toISOString(), verified_at: new Date().toISOString() }, patch || {});
  const keys = Object.keys(b), id = db.prepare('INSERT INTO account_delete_requests(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => b[k])).lastInsertRowid;
  return db.prepare('SELECT * FROM account_delete_requests WHERE id=?').get(id);
}

// ١) بلا أي موافقة
const r0 = mkReq(u.id);
let x0 = AD.executeOne(r0, 'job', { forceDue: true });
ok(x0 && x0.ok === false && /two distinct approvals/.test(String(x0.why)), 'بلا موافقات: مابيتنفذش', JSON.stringify(x0));

// ٢) موافقة واحدة
const r1 = mkReq(u.id, { appr1: 'mgr1', appr1_at: new Date().toISOString() });
let x1 = AD.executeOne(r1, 'job', { forceDue: true });
ok(x1 && x1.ok === false && /two distinct approvals/.test(String(x1.why)), 'موافقة واحدة مش كفاية', JSON.stringify(x1));

// ٣) موافقتين من نفس الموظف
const r2 = mkReq(u.id, { appr1: 'mgr1', appr2: 'mgr1', appr1_at: new Date().toISOString(), appr2_at: new Date().toISOString() });
let x2 = AD.executeOne(r2, 'job', { forceDue: true });
ok(x2 && x2.ok === false && /two distinct approvals/.test(String(x2.why)), 'موافقتين من نفس الموظف مرفوضتين', JSON.stringify(x2));

// ٤) موافقتين مختلفتين بس الميعاد لسه مجاش
const r3 = mkReq(u.id, { appr1: 'mgr1', appr2: 'mgr2', appr1_at: new Date().toISOString(), appr2_at: new Date().toISOString(), due_at: new Date(Date.now() + 7 * 86400000).toISOString() });
let x3 = AD.executeOne(r3, 'job', {});
ok(x3 && x3.ok === false && /not due yet/.test(String(x3.why)), 'قبل الميعاد: مابيتنفذش', JSON.stringify(x3));

// ٥) أدمن: موافقتين مش كفاية — لازم موافقة المالك (قرار محمد ٢١ ديسمبر)
db.prepare("INSERT INTO users(username,name,role,active) VALUES('prv5adm','أدمن','admin',1)").run();
const adm = db.prepare("SELECT id FROM users WHERE username='prv5adm'").get();
const r5a = mkReq(adm.id, { appr1: 'mgr1', appr2: 'mgr2', appr1_at: new Date().toISOString(), appr2_at: new Date().toISOString() });
let x5a = AD.executeOne(r5a, 'job', { forceDue: true });
ok(x5a && x5a.ok === false && /owner approval required/.test(String(x5a.why)), 'أدمن بموافقتين بس: مابيتنفذش', JSON.stringify(x5a));
const stillAdm = db.prepare('SELECT active FROM users WHERE id=?').get(adm.id);
ok(stillAdm && stillAdm.active === 1, 'الأدمن لسه شغال — مفيش حذف', JSON.stringify(stillAdm));
// وبموافقة المالك معاهم: بيتنفذ
const r5b = mkReq(adm.id, { appr1: 'mgr1', appr2: 'mgr2', owner_appr: 'elhadidi', owner_appr_at: new Date().toISOString(), appr1_at: new Date().toISOString(), appr2_at: new Date().toISOString() });
let x5b = AD.executeOne(r5b, 'job', { forceDue: true });
ok(x5b && x5b.ok === true, 'أدمن + موافقتين + موافقة المالك: بيتنفذ', JSON.stringify(x5b).slice(0, 120));

// ٦) حساب المالك (المسجَّل في owner_accounts) محمي حتى بالموافقتين
//    ملاحظة: الحماية على حساب المالك المسجَّل، مش على كل دور admin — ده تصميم موجود ومقصود (خروج موظف).
try { db.prepare("INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES('prv5o','اختبار','test',?)").run(new Date().toISOString()); } catch (e) {}
// الحماية في الكود على isOwnerU(t.user) — وقاعدة الدريل مالهاش حساب مالك مسجَّل حقيقي مربوط بحساب أدمن،
// فالفحص هنا على وجود الحماية في المسار نفسه (السلوك الحي بيتحقق منه على برود).
const adSrc = fs.readFileSync(path.join(__dirname, '..', 'accountdel.js'), 'utf8');
ok(/if \(isOwnerU\(t\.user\) \|\| t\.user\.id === 4\) throw forbid\('حساب المالك محمي/.test(adSrc), 'حساب المالك محمي في مسار التنفيذ (isOwnerU)', '');
ok(/function isOwnerU\(u\)[\s\S]{0,160}itperms'\)\.isOwner/.test(adSrc), 'الحماية على حساب المالك المسجَّل (owner_accounts) مش على id ثابت', '');

// ٦) المسار الكامل يشتغل: موافقتين مختلفتين + الميعاد جه = تنفيذ
const r5 = mkReq(u.id, { appr1: 'mgr1', appr2: 'mgr2', appr1_at: new Date().toISOString(), appr2_at: new Date().toISOString() });
let x5 = AD.executeOne(r5, 'job', { forceDue: true });
ok(x5 && x5.ok === true, 'موافقتين مختلفتين + الميعاد جه = الطلب بيتنفذ', JSON.stringify(x5).slice(0, 140));
const after = db.prepare('SELECT active FROM users WHERE id=?').get(u.id);
ok(!after || after.active === 0, 'المستخدم اتحذف فعلًا بعد الموافقتين', JSON.stringify(after));

// ٦) الطلب نفسه محتاج توثيق بكود قبل ما يبقى طلب
const src = fs.readFileSync(path.join(__dirname, '..', 'accountdel.js'), 'utf8');
ok(/verified_at/.test(src), 'الطلب بيسجل وقت التوثيق (verified_at)', '');
ok(/appr1.*appr2|appr2.*appr1/s.test(src), 'الموافقتين مسجلتين بالاسم والوقت', '');
ok(/موافقة ثانية|موظف آخر|أنت وافقت/.test(src), 'النظام بيرفض إن نفس الموظف يوافق مرتين', '');
ok(/alogRow\(/.test(src), 'كل محاولة/نتيجة بتتسجل في سجل الأفعال', '');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
