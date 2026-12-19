'use strict';
// اختبار بوابة القسم (قاعدة المالك 2026-12-19): مفيش مهمة تتسجل في tasks من غير dept.
// البوابة على مستوى القاعدة (trigger) + على مستوى الحقل (req في meta) + المهام المولّدة بتاخد قسمها من مصدرها.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dept-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, status TEXT, dept TEXT, verified_at TEXT)");
db.exec("CREATE TRIGGER tasks_dept_required BEFORE INSERT ON tasks WHEN NEW.dept IS NULL OR TRIM(NEW.dept)='' BEGIN SELECT RAISE(ABORT,'مفيش مهمة من غير قسم: dept مطلوب عند الإنشاء'); END");

let rejected = false;
try { db.prepare("INSERT INTO tasks(code,title,status,dept,verified_at) VALUES('T-1','بلا قسم','جديدة',NULL,'2026-12-19')").run(); } catch (e) { rejected = /dept/.test(String(e.message)); }
ok(rejected, 'إدخال مهمة بلا قسم → مرفوض');

let rejected2 = false;
try { db.prepare("INSERT INTO tasks(code,title,status,dept,verified_at) VALUES('T-2','قسم مسافات','جديدة','   ','2026-12-19')").run(); } catch (e) { rejected2 = /dept/.test(String(e.message)); }
ok(rejected2, 'إدخال مهمة بقسم فاضي (مسافات) → مرفوض');

let accepted = false;
try { db.prepare("INSERT INTO tasks(code,title,status,dept,verified_at) VALUES('T-3','بقسم','جديدة','التشغيل','2026-12-19')").run(); accepted = true; } catch (e) { accepted = false; }
ok(accepted, 'إدخال مهمة بقسم → مقبول');
ok(db.prepare("SELECT COUNT(*) c FROM tasks").get().c === 1, 'المرفوض ماتسجلش — الجدول فيه صف واحد بس');

const M = require('../meta');
const f = (M.entities.tasks.fields || []).find((x) => x.k === 'dept');
ok(!!f, 'حقل «القسم» موجود في نموذج المهمة');
ok(!!f && f.req === true, 'القسم إلزامي (req) — السيرفر بيرفض الحفظ من غيره');
ok(!!f && f.opts === 'task_depts', 'القسم بياخد قايمة الأقسام الموحدة');
const L = (M.FIXED || {}).task_depts || [];
ok(L.length >= 10 && L.indexOf('غير مصنّف') >= 0, 'قايمة الأقسام موجودة وفيها «غير مصنّف» (' + L.length + ' قسم)');

const TS = require('../tasksync');
ok(typeof TS.deptFor === 'function', 'tasksync بيحدد قسم المهمة المولّدة');
['appr:signup:3', 'edit:/it-perms#1', 'edit:/backup-x/now#1', 'edit:/client-errors#1', 'edit:/driver-accounts/372#1', 'edit:/operations#1', 'edit:/expenses#1', 'edit:/comments#1', 'edit:/tour/event#1'].forEach((k) => {
  const d = TS.deptFor(k);
  ok(L.indexOf(d) >= 0, 'قسم المولّدة من ' + k + ' = «' + d + '» موجود في القايمة');
});

try { db.close(); } catch (e) {}
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
