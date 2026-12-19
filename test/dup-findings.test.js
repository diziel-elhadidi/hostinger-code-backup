'use strict';
// اختبار كاشف التكرار (VRF-14): الشاشة/الزرار المتكرر والمهام المتطابقة بتظهر في قايمة، ومفيش حذف.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const DUP = require('../scripts/dup-scan');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dup-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE screens(screen_no INTEGER PRIMARY KEY, screen_name TEXT, file TEXT)");
db.exec("CREATE TABLE buttons(id INTEGER PRIMARY KEY AUTOINCREMENT, screen_no INTEGER, button_no INTEGER, button_label TEXT, button_id TEXT, handler TEXT, gate TEXT, unlabeled INTEGER DEFAULT 0)");
db.exec("CREATE TABLE tasks(code TEXT, title TEXT, auto_key TEXT)");
db.exec("INSERT INTO screens VALUES(1,'pageA','a.js'),(2,'pageB','b.js')");
const H = '() => rentDecide(row, 1)';
const insB = db.prepare('INSERT INTO buttons(screen_no,button_no,button_label,handler) VALUES(?,?,?,?)');
insB.run(1, 1, 'اعتماد الفاتورة', H);
insB.run(1, 2, 'قفل الفاتورة', H);
insB.run(1, 3, 'حفظ', '() => saveThing(row, 2)');
insB.run(2, 1, 'فتح', '() => openThing(row, 3)');
const insT = db.prepare('INSERT INTO tasks(code,title,auto_key) VALUES(?,?,?)');
insT.run('TK-1', 'تعديل client-errors (آلي من الواجهة)', 'edit:/x#1');
insT.run('TK-2', 'تعديل client-errors (آلي من الواجهة)', 'edit:/x#2');
insT.run('TK-3', 'مراجعة عقد المورد السنوي', 'plan:1');
insT.run('TK-4', 'مراجعة عقد المورد السنوى', 'plan:2');

const out = DUP.scan(db);
ok(out.button_groups.length === 1, 'زرار مكرر جوه الشاشة → مجموعة واحدة');
ok(out.button_groups[0].length === 2, 'المجموعة فيها الزرارين (لابلز أعمال مش قياسية)');
ok(out.screen_pairs.length === 0, 'مفيش شاشتين متطابقة في العينة');
ok(out.exact_title_groups.length === 1, 'عنوانين متطابقين → مجموعة واحدة');
ok(out.similar_pairs.length >= 1, 'العناوين المتشابهة ≥ ٩٠٪ اتكشفت');
const n = DUP.save(db, out);
ok(n > 0, 'التقرير اتكتب في dup_findings (' + n + ' صف)');
const kinds = db.prepare('SELECT kind, COUNT(*) c FROM dup_findings GROUP BY kind').all().map((r) => r.kind);
ok(kinds.indexOf('زر مكرر') >= 0 && kinds.indexOf('عنوان مهمة متطابق') >= 0, 'الأنواع اتسجلت');
ok(db.prepare('SELECT COUNT(*) c FROM buttons').get().c === 4 && db.prepare('SELECT COUNT(*) c FROM tasks').get().c === 4, 'مفيش حذف: الأزرار والمهام زي ما هي');
try { db.close(); } catch (e) { /* ignore */ }
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
