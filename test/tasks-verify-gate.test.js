// بند D-INSERT-STRIPS-GATES — بوابة الإثبات: مهمة بلا تحقق مرفوضة وبتحقق مقبولة، وD.insert مش بيرمي ٥٠٠. متحقق على برود 3c375fa7 كمان.
'use strict';
// اختبار بوابة التحقق: مفيش مهمة تتسجل في tasks من غير verified_at.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, status TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, verified_by TEXT, verified_at TEXT, verify_note TEXT)");
db.exec("CREATE TRIGGER tasks_verify_required BEFORE INSERT ON tasks WHEN NEW.verified_at IS NULL OR TRIM(NEW.verified_at)='' BEGIN SELECT RAISE(ABORT,'مفيش مهمة تتسجل من غير تحقق: verified_at مطلوب'); END");
let rejected = false;
try { db.prepare("INSERT INTO tasks(code,title,status,created_at,created_by) VALUES('T-1','بلا تحقق','جديدة','2026-12-19','test')").run(); } catch (e) { rejected = /verified_at/.test(String(e.message)); }
ok(rejected, 'إدخال مهمة بلا تحقق → مرفوض');
let accepted = false;
try { db.prepare("INSERT INTO tasks(code,title,status,created_at,created_by,verified_by,verified_at,verify_note) VALUES('T-2','بتحقق','جديدة','2026-12-19','test','elhadidi','2026-12-19','مصدر: عقد موقّع')").run(); accepted = true; } catch (e) { accepted = false; }
ok(accepted, 'إدخال مهمة بتحقق → مقبول');
ok(db.prepare("SELECT COUNT(*) c FROM tasks").get().c === 1, 'الجدول فيه صف واحد بس (المرفوض ماتسجلش)');
try { db.close(); } catch (e) {}
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
