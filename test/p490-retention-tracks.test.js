'use strict';
// ============================================================================
// test/p490-retention-tracks.test.js — بند ٤٩٠: تنفيذ مدة الاحتفاظ لنقاط تتبع الموقع
//   سياسة الخصوصية §٩: نقاط التتبع ٩٠ يوم من إغلاق الرحلة، وسجل الرحلة الأساسي بيفضل.
//   node test/p490-retention-tracks.test.js
// قاعدة SQLite حقيقية في الذاكرة (node:sqlite) — من غير سيرفر ومن غير بيانات حقيقية.
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (got, want, label) => ok(+got === +want, label, `متوقع ${want} · طلع ${got}`);

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), '.p490-'));   // 2026-12-19 (أمر main): tmpdir مش الـhome — الأطلال كانت بتتكوم
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE operations (code TEXT PRIMARY KEY, status TEXT, delivery_date TEXT, start_date TEXT, is_test INTEGER DEFAULT 0)`);
db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, closed_at TEXT, active INTEGER DEFAULT 1, party TEXT, person_code TEXT, last_login TEXT)`);
db.exec(`CREATE TABLE persons (code TEXT PRIMARY KEY, name TEXT, national_id TEXT, phone TEXT, address TEXT, commercial_reg TEXT, tax_no TEXT, notes TEXT)`);
db.exec(`CREATE TABLE person_links (person_code TEXT, entity_code TEXT)`);
db.exec(`CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT)`);
db.exec(`CREATE TABLE drivers (code TEXT PRIMARY KEY, user_id INTEGER)`);
db.exec(`CREATE TABLE attachments (id INTEGER PRIMARY KEY, ref_code TEXT, name TEXT, stored TEXT)`);
db.exec(`CREATE TABLE signups (id INTEGER PRIMARY KEY, status TEXT, created_at TEXT, is_test INTEGER DEFAULT 0)`);
db.exec(`CREATE TABLE signup_docs (id INTEGER PRIMARY KEY, signup_id INTEGER)`);
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
db.exec(`CREATE TABLE track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, speed REAL, ts INTEGER NOT NULL)`);

const DAY = 86400000, NOW = Date.now();
const dAgo = (n) => new Date(NOW - n * DAY).toISOString().slice(0, 10);
const msAgo = (n) => NOW - n * DAY;

// نقلة قفلت من ١٢٠ يوم، ونقلة قفلت من ١٠ أيام، ونقلة لسه مفتوحة (من غير تاريخ تسليم)
db.prepare('INSERT INTO operations(code,status,delivery_date,start_date) VALUES(?,?,?,?)').run('OP-OLD', 'مكتملة', dAgo(120), dAgo(125));
db.prepare('INSERT INTO operations(code,status,delivery_date,start_date) VALUES(?,?,?,?)').run('OP-NEW', 'مكتملة', dAgo(10), dAgo(15));
db.prepare('INSERT INTO operations(code,status,delivery_date,start_date) VALUES(?,?,?,?)').run('OP-OPEN', 'جارية', null, dAgo(200));
const pt = db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)');
pt.run('OP-OLD', 30, 31, msAgo(200));   // قديمة جدًا — تمسح
pt.run('OP-OLD', 30, 31, msAgo(130));   // أقدم من ٩٠ يوم — تمسح
pt.run('OP-OLD', 30, 31, msAgo(2));     // جديدة (النقلة قفلت من ١٢٠ يوم بس النقطة دي من يومين) — تتشال برضه لأن النقلة نفسها خرجت من المدة
pt.run('OP-NEW', 30, 31, msAgo(5));     // النقلة قفلت من ١٠ أيام — متلمسش
pt.run('OP-OPEN', 30, 31, msAgo(300));  // نقلة مفتوحة — مفيش إغلاق، فمفيش مدة بتبدأ

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const audits = [];
stub('../db', {
  DATA_DIR: DIR, db, now: () => new Date().toISOString(), getSettings: () => ({}), getRow: () => null, bump: () => {},
  audit: (u, a, e, c, d) => audits.push({ a, d }), noTest: () => '', prepare: (q) => db.prepare(q),
});
// retention.js بينفذ dry() وقت التحميل لو مفيش argv — بنمنع ده عشان الاختبار يتحكم في اللي بيتنفذ
process.argv[2] = 'test';
let R;
try { R = require('../retention'); }
catch (e) { console.log('✗ تحميل retention فشل: ' + (e && e.message)); process.exit(1); }

// ---------- ١) المدة ٩٠ يوم ----------
eq(R.TRACK_DAYS, 90, 'مدة نقاط التتبع ٩٠ يوم (زي سياسة الخصوصية)');

// ---------- ٢) العدّ قبل الحذف ----------
const due = R.tracksDue();
eq(due.length, 1, 'نقلة واحدة مستحقة الحذف (اللي قفلت من ١٢٠ يوم)');
ok(String(due[0].operation) === 'OP-OLD', 'النقلة المستحقة هي OP-OLD', 'طلع ' + due[0].operation);
eq(due[0].n, 3, 'عدد نقاط OP-OLD المستحقة ٣');
const total = db.prepare('SELECT COUNT(*) n FROM track_points').get().n;
eq(total, 5, 'إجمالي النقاط قبل الحذف ٥');

// ---------- ٣) التقرير الليلي بيشوفها ----------
const rep = R.report();
eq(rep.tracks_due_ops, 1, 'تقرير الاحتفاظ بيعرض نقلة مستحقة');
eq(rep.tracks_due_points, 3, 'تقرير الاحتفاظ بيعرض ٣ نقاط مستحقة');
eq(rep.tracks_days, 90, 'تقرير الاحتفاظ بيقول المدة ٩٠ يوم');

// ---------- ٤) الحذف ----------
const del = R.purgeTracks();
eq(del, 3, 'اتمسح ٣ نقاط');
eq(db.prepare("SELECT COUNT(*) n FROM track_points WHERE operation='OP-OLD'").get().n, 0, 'مفيش نقطة متبقية على النقلة القديمة');
eq(db.prepare("SELECT COUNT(*) n FROM track_points WHERE operation='OP-NEW'").get().n, 1, 'نقلة قفلت من ١٠ أيام: نقاطها زي ما هي');
eq(db.prepare("SELECT COUNT(*) n FROM track_points WHERE operation='OP-OPEN'").get().n, 1, 'نقلة مفتوحة: نقاطها زي ما هي (مفيش إغلاق لسه)');

// ---------- ٥) الحذف بيتسجل في التدقيق ----------
const aud = db.prepare("SELECT detail FROM audit WHERE action='retention_track_purge'").all();
ok(aud.length === 1 && JSON.parse(aud[0].detail).deleted === 3, 'الحذف اتسجل في التدقيق بعدد الصفوف', JSON.stringify(aud));

// ---------- ٦) الشغل التاني لسه شغال (مش اتكسر) ----------
ok(typeof R.accountsDue === 'function' && typeof R.docsDue === 'function' && typeof R.corrDue === 'function', 'قواعد الاحتفاظ القديمة لسه موجودة');

// ---------- ٧) الحذف بيتكرر من غير ضرر ----------
eq(R.purgeTracks(), 0, 'تشغيل تاني: صفر صفوف (مفيش حذف مكرر)');

try { db.close(); fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
