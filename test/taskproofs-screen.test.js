'use strict';
// اختبار قاعدة «التوثيق برقم الشاشة ورقم الزرار» (VRF-13): دليل من غيرهم → مرفوض.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'proofscreen-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE task_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT, ref TEXT, note TEXT, by TEXT, at TEXT NOT NULL, screen_no TEXT, button_no TEXT)");
db.exec("CREATE TRIGGER task_proofs_screen_required BEFORE INSERT ON task_proofs WHEN NEW.screen_no IS NULL OR TRIM(NEW.screen_no)='' OR NEW.button_no IS NULL OR TRIM(NEW.button_no)='' BEGIN SELECT RAISE(ABORT,'مفيش دليل من غير رقم شاشة ورقم زرار: screen_no + button_no مطلوبين'); END");

const ins = (s, b) => db.prepare("INSERT INTO task_proofs(task_code,kind,ref,by,at,screen_no,button_no) VALUES('T-1','commit','abc','x','2026-12-19',?,?)").run(s, b);
let r1 = false; try { ins(null, null); } catch (e) { r1 = /screen_no/.test(String(e.message)); }
ok(r1, 'دليل بلا رقم شاشة ولا زرار → مرفوض');
let r2 = false; try { ins('91', null); } catch (e) { r2 = /screen_no/.test(String(e.message)); }
ok(r2, 'دليل برقم شاشة بس من غير زرار → مرفوض');
let r3 = false; try { ins(null, '7'); } catch (e) { r3 = /screen_no/.test(String(e.message)); }
ok(r3, 'دليل برقم زرار بس من غير شاشة → مرفوض');
let r4 = false; try { ins('  ', '  '); } catch (e) { r4 = /screen_no/.test(String(e.message)); }
ok(r4, 'دليل بأرقام مسافات → مرفوض');
let okd = false; try { ins('91', '7'); okd = true; } catch (e) { okd = false; }
ok(okd, 'دليل برقم شاشة ورقم زرار → مقبول');
ok(db.prepare('SELECT COUNT(*) c FROM task_proofs').get().c === 1, 'المرفوض ماتسجلش — صف واحد بس');
try { db.close(); } catch (e) { /* ignore */ }
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
