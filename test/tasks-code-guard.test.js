'use strict';
// اختبار قاعدة «مفيش مهمة بدون رقم» (VRF-01/02): الترجرات بتمنع أي مهمة بلا كود.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeguard-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT)");
db.exec("CREATE TRIGGER tasks_code_fill AFTER INSERT ON tasks WHEN NEW.code IS NULL OR TRIM(NEW.code)='' BEGIN UPDATE tasks SET code='TSK-'||NEW.id WHERE id=NEW.id; END");
db.exec("CREATE TRIGGER tasks_code_guard BEFORE UPDATE OF code ON tasks WHEN NEW.code IS NULL OR TRIM(NEW.code)='' BEGIN SELECT RAISE(ABORT,'كود المهمة مطلوب: مفيش مهمة بدون رقم'); END");

db.prepare("INSERT INTO tasks(title) VALUES('بلا كود')").run();
const r1 = db.prepare('SELECT code FROM tasks WHERE title=?').get('بلا كود');
ok(!!r1 && /^TSK-\d+$/.test(String(r1.code)), 'إدخال بلا كود → الترجر بيدّيه رقم (TSK-n)');

let rej = false;
try { db.prepare("UPDATE tasks SET code='' WHERE title='بلا كود'").run(); } catch (e) { rej = /كود المهمة مطلوب/.test(String(e.message)); }
ok(rej, 'مسح الكود بتحديث → مرفوض');

let okSet = false;
try { db.prepare("UPDATE tasks SET code='PL-810' WHERE title='بلا كود'").run(); okSet = true; } catch (e) { okSet = false; }
ok(okSet, 'كود صريح → مقبول');
ok(db.prepare('SELECT COUNT(*) c FROM tasks').get().c === 1, 'الجدول فيه صف واحد بس');
try { db.close(); } catch (e) { /* ignore */ }
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
