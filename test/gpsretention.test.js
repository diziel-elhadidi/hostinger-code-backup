'use strict';
// 2026-12-19 (أمر main): سياسة الاحتفاظ بالـGPS موعدها قانوني — محتاجة دليل مش كلام.
// السكربت الأصلي كان في .cagefs/tmp (مجلد مؤقت). النسخة المرجعية بقت في scripts/gpsretention.js.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

const SRC = path.join(__dirname, '..', 'scripts', 'gpsretention.js');
ok(fs.existsSync(SRC), 'scripts/gpsretention.js موجود في الريبو');
const txt = fs.readFileSync(SRC, 'utf8');
ok(/النسخة المرجعية هنا/.test(txt), 'سطر «النسخة المرجعية هنا» موجود في أول الملف');
const M = require(SRC);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-gpsret-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
const MS = 86400000, old = Date.now() - 120 * MS;
db.exec(`CREATE TABLE operations(code TEXT, status TEXT, driver TEXT);
CREATE TABLE shortages(operation TEXT);
CREATE TABLE drivers(code TEXT, user_id INTEGER);
CREATE TABLE track_points(id INTEGER PRIMARY KEY, operation TEXT, ts INTEGER);
CREATE TABLE device_locs(id INTEGER PRIMARY KEY, user_id INTEGER, ts INTEGER);`);
db.prepare('INSERT INTO operations VALUES(?,?,?)').run('CL1', 'تم التسليم', null);   // مقفولة
db.prepare('INSERT INTO operations VALUES(?,?,?)').run('OP1', 'جارية', null);        // مفتوحة
db.prepare('INSERT INTO operations VALUES(?,?,?)').run('SH1', 'تم التسليم', null);   // مقفولة بس عليها عجز
db.prepare('INSERT INTO shortages VALUES(?)').run('SH1');
db.prepare('INSERT INTO track_points VALUES(?,?,?)').run(1, 'CL1', old);
db.prepare('INSERT INTO track_points VALUES(?,?,?)').run(2, 'OP1', old);
db.prepare('INSERT INTO track_points VALUES(?,?,?)').run(3, 'SH1', old);
db.prepare('INSERT INTO track_points VALUES(?,?,?)').run(4, 'CL1', Date.now());      // جديدة
const r = M.run(db);
const left = db.prepare('SELECT id FROM track_points ORDER BY id').all().map((x) => x.id);
ok(!left.includes(1), 'نقطة نقلعة مقفولة وأقدم من 90 يوم: اتمسحت');
ok(left.includes(2), 'نقطة نقلعة مفتوحة: محمية');
ok(left.includes(3), 'نقطة نقلعة عليها عجز مسجل: محمية');
ok(left.includes(4), 'نقطة حديثة: محمية');
ok(r.track_points === 1, 'العدّاد قال صف واحد اتمسح (' + r.track_points + ')');
ok(r.kept === 2, 'العدّاد قال صفين محميين (' + r.kept + ')');
const run1 = M.lastRun(db);
ok(!!run1 && run1.kind === 'gps', 'التشغيل اتسجل في retention_runs');
ok(String(run1.note || '').includes('days=90'), 'السجل فيه المدة (days=90)');
db.close();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.error('تنضيف ' + dir + ': ' + e.message); }
console.log(fails ? 'FAILED: ' + fails : 'OK');
process.exit(fails ? 1 : 0);
