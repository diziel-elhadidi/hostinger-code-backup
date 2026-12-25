'use strict';
// MISSING-TABLES-SWALLOW-WRITES — بند 55 (مسار المحاسب والمراجع)
//   العيب: الإقلاع بينفّذ schemaboot بـ{schema:false} (أعمدة بس)، فأي جدول اتضاف لـschema.sql
//   بعد ما القاعدة اتعملت عمره ما بيتعمل — والكود بيحاول يكتب فيه والخطأ بيتبلع (swallowed_write)،
//   يعني الشاشة بتقول «تم» ومفيش حاجة اتحفظت.
//   الاختبار: قاعدة من غير الجداول دي → createMissingTables بتعملهم → الكتابة بتنجح بدل ما تتبلع،
//   والقاعدة القديمة ما بتتلمسش (مفيش ALTER ولا DROP ولا كتابة بيانات).
//   node test/missing-tables-boot.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'missing-tables-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
// جدول قديم فيه بيانات — لازم يفضل زي ما هو
db.exec("CREATE TABLE campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, is_test INTEGER DEFAULT 0);");
db.prepare("INSERT INTO campaigns(name) VALUES('حملة قديمة')").run();

const SB = require('../schemaboot');
const has = (t) => !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t);

// الجداول اللي الكود بيكتب فيها ومكانتش بتتعمل على قاعدة موجودة
const TARGETS = ['content_items', 'doc_decision'];
for (const t of TARGETS) ok(!has(t), 'MISSING-TABLES-SWALLOW-WRITES: ' + t + ' ناقص قبل الإصلاح');

// العَرَض: الكتابة بترمي no such table (وده اللي كان بيتبلع بصمت)
let symptom = null;
try { db.prepare("INSERT INTO content_items(id) VALUES(1)").run(); } catch (e) { symptom = e.message; }
ok(/no such table/i.test(String(symptom || '')), 'MISSING-TABLES-SWALLOW-WRITES: قبل الإصلاح الكتابة بترمي no such table', String(symptom));

const r = SB.createMissingTables(db);
ok(r.failed.length === 0, 'MISSING-TABLES-SWALLOW-WRITES: مفيش جدول فشل إنشاؤه', JSON.stringify(r.failed));
for (const t of TARGETS) ok(has(t), 'MISSING-TABLES-SWALLOW-WRITES: ' + t + ' اتعمل من schema.sql');
ok(r.created.length >= 100, 'MISSING-TABLES-SWALLOW-WRITES: الإقلاع بيعمل كل الجداول الناقصة من schema.sql', 'اتعمل ' + r.created.length);

// الكتابة بقت بتنجح
let writeErr = null;
try {
  const cols = db.prepare('PRAGMA table_info(content_items)').all().map((c) => c.name);
  ok(cols.length > 3, 'MISSING-TABLES-SWALLOW-WRITES: content_items جدول حقيقي بأعمدة (' + cols.length + ')');
  db.prepare("INSERT INTO doc_decision(ref,at,by_who,ar_text,en_text) VALUES('DEC-T1','2026-12-25','tester','قرار','decision')").run();
} catch (e) { writeErr = e; }
ok(writeErr === null, 'MISSING-TABLES-SWALLOW-WRITES: الكتابة في doc_decision بقت بتنجح (مش بتتبلع)', writeErr && writeErr.message);
eq(db.prepare('SELECT COUNT(*) c FROM doc_decision').get().c, 1, 'MISSING-TABLES-SWALLOW-WRITES: الصف اتحفظ فعلًا');

// مفيش مساس بالقاعدة القديمة
eq(db.prepare('SELECT COUNT(*) c FROM campaigns').get().c, 1, 'MISSING-TABLES-SWALLOW-WRITES: بيانات الجدول القديم زي ما هي');
const r2 = SB.createMissingTables(db);
eq(r2.created.length, 0, 'MISSING-TABLES-SWALLOW-WRITES: تشغيل تاني = صفر إنشاء (idempotent)');
eq(db.prepare('SELECT COUNT(*) c FROM campaigns').get().c, 1, 'MISSING-TABLES-SWALLOW-WRITES: التشغيل التاني مالمسش البيانات');

// الملف نفسه مابيعملش ALTER/DROP/DELETE
const SRC = fs.readFileSync(path.join(__dirname, '..', 'schemaboot.js'), 'utf8');
const fnBody = SRC.slice(SRC.indexOf('function createMissingTables'), SRC.indexOf('function applyOn'));
ok(!/ALTER TABLE|DROP |DELETE FROM|UPDATE /i.test(fnBody), 'MISSING-TABLES-SWALLOW-WRITES: دالة الإنشاء فيها CREATE بس (مفيش ALTER/DROP/DELETE/UPDATE)');

console.log(fails ? `\n${fails} فشل` : '\nMISSING-TABLES-SWALLOW-WRITES: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
