'use strict';
// test/testdata-purge.test.js — 2026-12-22 · تصفير البيانات التجريبية قبل التشغيل (قرار محمد)
//
// المطلوب: سكربت تنضيف حقيقي في ops/ —
//   • يوقف الحسابات (جلسات + توكنات) قبل مسح أي مستخدم
//   • يمسح: مستندات العمل · حسابات البوابة والسواقين · الصفوف التشغيلية
//   • يسيب: الليدز وتسجيلات الموقع والبيانات المرجعية والمهام وبنود النظام
//   • الأكواد ترجع من ١ ما عدا المهام
//   • --dry افتراضي · --apply صريح · نسخة احتياطية متحققة قبل أي مسح
//
// بيفشل على الكود القديم (مفيش ops/testdata-purge.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

let P = null;
try { P = require(path.join(ROOT, 'ops', 'testdata-purge')); } catch (e) { P = null; }
ok(!!P && typeof P.run === 'function', 'فيه ops/testdata-purge.js');
if (!P) { console.log('\nFAILED: مفيش testdata-purge.js'); process.exit(1); }

// ---- قاعدة تجريبية فيها اللي يتمسح واللي يفضل ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'purge-'));
const dbPath = path.join(dir, 'app.db');
const db = new DatabaseSync(dbPath);
db.exec(`
CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, role TEXT, active INTEGER DEFAULT 1);
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER);
CREATE TABLE auth_tokens (id INTEGER PRIMARY KEY, user_id INTEGER, token TEXT);
CREATE TABLE operations (code TEXT PRIMARY KEY);
CREATE TABLE ops_seq_probe (id INTEGER PRIMARY KEY AUTOINCREMENT, x TEXT);
CREATE TABLE offers (code TEXT PRIMARY KEY);
CREATE TABLE bol_payments (id INTEGER PRIMARY KEY, op_code TEXT);
CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_code TEXT);
CREATE TABLE documents (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER);
CREATE TABLE parties (code TEXT PRIMARY KEY);
CREATE TABLE trucks (code TEXT PRIMARY KEY);
CREATE TABLE drivers (code TEXT PRIMARY KEY);
CREATE TABLE signups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT);
CREATE TABLE leads (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE cargo_types (code TEXT PRIMARY KEY, name_ar TEXT);
CREATE TABLE truck_types (code TEXT PRIMARY KEY, name_ar TEXT);
CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
`);
const ins = (t, vals, n) => { const q = Array(n).fill('?').join(','); for (const v of vals) db.prepare('INSERT INTO ' + t + ' VALUES(' + q + ')').run(...v); };
ins('users', [[1, 'admin', 'admin', 1], [2, 'portal1', 'portal', 1], [3, 'drv1', 'driver', 1], [4, 'sales1', 'sales', 1]], 4);
ins('sessions', [['t1', 2], ['t2', 3], ['t3', 1]], 2);
ins('auth_tokens', [[1, 2, 'a'], [2, 1, 'b']], 3);
ins('operations', [['OP1'], ['OP2']], 1);
ins('offers', [['OF1']], 1);
ins('bol_payments', [[1, 'OP1']], 2);
ins('attachments', [[1, 'OP1']], 2);
ins('documents', [[1, 'عقد']], 2);
ins('notifications', [[1, 2]], 2);
ins('parties', [['CL1']], 1);
ins('trucks', [['TR1']], 1);
ins('drivers', [['DR1']], 1);
ins('signups', [[1, 'lead-a'], [2, 'lead-b']], 2);
ins('leads', [[1, 'L1']], 2);
ins('cargo_types', [['G', 'جاف']], 2);
ins('truck_types', [['T', 'تريلا']], 2);
ins('tasks', [[1, 'مهمة']], 2);
ins('ops_seq_probe', [[1, 'a']], 2);
ins('settings', [['env_name', 'test']], 2);
db.exec("INSERT INTO ops_seq_probe(x) VALUES('a')");
db.exec("UPDATE sqlite_sequence SET seq=7 WHERE name='ops_seq_probe'");
db.exec("INSERT INTO tasks(title) VALUES('t2')");
db.exec("UPDATE sqlite_sequence SET seq=9 WHERE name='tasks'");
db.exec("INSERT INTO signups(name) VALUES('s3')");
db.exec("UPDATE sqlite_sequence SET seq=4 WHERE name='signups'");
db.close();

const open = () => new DatabaseSync(dbPath);
const cnt = (d, t) => Number(d.prepare('SELECT COUNT(*) c FROM ' + t).get().c);

// ---- ١) dry-run: مفيش أي تغيير ----
let d = open();
const before = { users: cnt(d, 'users'), ops: cnt(d, 'operations'), sessions: cnt(d, 'sessions') };
const dry = P.run({ db: d, abs: dbPath, apply: false });
ok(dry.mode === 'dry', 'الوضع الافتراضي dry');
ok(dry.users === 2, 'حسابين هيتوقفوا (بوابة + سواق)', String(dry.users));
ok(dry.total_rows > 0, 'الخطة فيها صفوف', String(dry.total_rows));
ok(cnt(d, 'users') === before.users && cnt(d, 'operations') === before.ops && cnt(d, 'sessions') === before.sessions, 'dry ما غيّرش حاجة');
d.close();

// ---- ٢) apply: بيمسح المفروض ويسيب المفروض ----
d = open();
const r = P.run({ db: d, abs: dbPath, apply: true });
ok(!!r.backup && r.backup.integrity === 'ok', 'نسخة احتياطية متحققة قبل المسح', JSON.stringify(r.backup && r.backup.integrity));
ok(r.stopped === 2, 'الحسابات اتوقفت الأول', String(r.stopped));

ok(cnt(d, 'users') === 2, 'اتمسح حسابين (البوابة والسواق) والباقي ٢', String(cnt(d, 'users')));
ok(cnt(d, 'users') === 2 && d.prepare("SELECT COUNT(*) c FROM users WHERE role IN ('admin','sales')").get().c === 2, 'الأدمن والمبيعات فضلوا');
ok(cnt(d, 'sessions') === 1, 'جلسة الأدمن بس فضلت', String(cnt(d, 'sessions')));
ok(cnt(d, 'auth_tokens') === 1, 'توكن الأدمن بس فضل', String(cnt(d, 'auth_tokens')));
ok(d.prepare("SELECT COUNT(*) c FROM sessions WHERE user_id IN (2,3)").get().c === 0, 'جلسات الحسابات الممسوحة بقت باطلة');

for (const t of ['operations', 'offers', 'bol_payments', 'attachments', 'documents', 'parties', 'trucks', 'drivers']) {
  ok(cnt(d, t) === 0, 'اتصفّر: ' + t);
}
for (const t of ['signups', 'leads', 'cargo_types', 'truck_types', 'tasks', 'settings']) {
  ok(cnt(d, t) > 0, 'فضل زي ما هو: ' + t);
}

// ---- ٣) الأكواد ترجع من ١ ما عدا المهام ----
const seq = {};
for (const x of d.prepare('SELECT name, seq FROM sqlite_sequence').all()) seq[x.name] = x.seq;
ok(!seq.attachments, 'عدّاد جدول ممسوح (attachments) اتمسح — الأكواد ترجع من ١', JSON.stringify(seq));
ok(Number(seq.tasks) === 9, 'عدّاد المهام ما اتلمسش', JSON.stringify(seq));
ok(Number(seq.signups) === 4, 'عدّاد تسجيلات الموقع ما اتلمسش', JSON.stringify(seq));
d.close();

// ---- ٤) النسخة الاحتياطية بتسترجع ----
const b = new DatabaseSync(r.backup.file, { readOnly: true });
ok(cnt(b, 'operations') === 2 && cnt(b, 'users') === 4, 'النسخة فيها البيانات الأصلية كاملة', cnt(b, 'operations') + '/' + cnt(b, 'users'));
ok(String((b.prepare('PRAGMA integrity_check').get() || {}).integrity_check) === 'ok', 'النسخة سليمة');
b.close();

fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
