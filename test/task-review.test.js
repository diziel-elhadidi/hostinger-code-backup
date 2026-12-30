'use strict';
// 2026-12-19 (قرار محمد): ملاحظات مراجعة + تعديل حقول بتاريخ + رفع لقطة — على نسخة من القاعدة، مش على برود.
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'), path = require('path'), os = require('os');
const RN = require('../reviewnote');
const CG = require('../closeguard');
const SRC = process.env.DZ_SRC_DB || '/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-rn-'));
const DB = path.join(TMP, 'app.db');
// 2026-12-27 (عزل): المصدر ممكن يكون قالب فاضي (قالب الدريل في البوابة) أو مش موجود أصلًا (بيئة تطوير/CI).
// التيست بيعمل نسخة على أي حال، ولو المصدر مش موجود بيبني القاعدة من schema.sql — مش بيقع.
if (fs.existsSync(SRC)) {
  const copy = new DatabaseSync(SRC, { readOnly: true }); copy.exec("VACUUM INTO '" + DB + "'"); copy.close();
} else {
  console.log('مصدر القاعدة مش موجود (' + SRC + ') — بنبني قاعدة من schema.sql');
  const fresh = new DatabaseSync(DB);
  try { require('../schemaboot').applyOn(fresh); } catch (e) { console.log('schemaboot (بناء):', e.message); }
  fresh.close();
}
const db = new DatabaseSync(DB);
try { require('../schemaboot').applyOn(db); } catch (e) { console.log('schemaboot:', e.message); }   // 2026-12-19 (CI): الجداول الناقصة في قاعدة الريبو
let n = 0, bad = 0;
const t = (ok, m) => { n++; if (!ok) { bad++; console.log('✗ ' + m); } else console.log('  ✓ ' + m); };
// 2026-12-19 (CI): قاعدة الريبو ممكن تكون مفيهاش بنود «جديدة» — نزرع فيكستشر بدل ما التيست يقع
// 2026-12-27 (عزل): الفيكستشر كان بيترفض **بصمت** (تريجر tasks_verify_required بيرفض أي مهمة من غير verified_at)،
// والسطر اللي بعده كان بيقع بـTypeError. دلوقتي الإدخال بياخد verified_at، ولو الزرع فشل التيست بيقول السبب ويفشل — مش بيبلعه.
function seedNewTasks(codes) {
  const ins = db.prepare('INSERT INTO tasks(code,title,status,created_by,proof_kind,dept,verified_at,verified_by) VALUES(?,?,?,?,?,?,?,?)');
  const at = new Date().toISOString();
  for (const c of codes) {
    try { ins.run(c, 'بند اختبار ' + c, 'جديدة', 'test', 'none', 'التطوير', at, 'test'); }
    catch (e) { console.log('✗ تعذّر زرع فيكستشر ' + c + ' — ' + e.message); }
  }
}
{
  const have = db.prepare("SELECT COUNT(*) c FROM tasks WHERE status='جديدة'").get().c;
  if (!have) seedNewTasks(['TST-RN-1', 'TST-RN-2', 'TST-RN-3']);
  const after = db.prepare("SELECT COUNT(*) c FROM tasks WHERE status='جديدة'").get().c;
  if (!after) { console.log('✗ مفيش صف «جديدة» بعد الزرع — التيست مش قادر يقيس (مصدر: ' + SRC + ')'); process.exit(1); }
}
const codeRow = db.prepare("SELECT code FROM tasks WHERE status='جديدة' LIMIT 1").get();
if (!codeRow) { console.log('✗ مفيش بند اختبار — وقف'); process.exit(1); }
const code = codeRow.code;
console.log('بند الاختبار: ' + code);
t(RN.ensure(db) === 2, 'الجداول task_notes وtask_edits اتعملوا');
// ١) ملاحظتين على نفس البند — تتحفظوا الاتنين باسم كاتبه ووقته
const a = RN.addNote(db, { code, body: 'الدليل ناقص شاشة', by: 'rev1', at: '2026-12-19T09:00:00Z' });
const b = RN.addNote(db, { code, body: 'تمام بعد التعديل', by: 'rev2', at: '2026-12-19T09:05:00Z' });
t(a.id && b.id && a.id !== b.id, 'أكتر من ملاحظة على نفس البند');
t(RN.listNotes(db, code).length === 2, 'الملاحظتين موجودين');
t(a.by === 'rev1' && a.at && b.by === 'rev2', 'الكاتب والوقت محفوظين');
t(!Object.keys(RN).includes('deleteNote'), 'مفيش دالة حذف ملاحظة — بتتخزن للأبد');
// ٢) تعديل حقل: قديم/جديد مسجلين
const before = db.prepare('SELECT dept FROM tasks WHERE code=?').get(code).dept;
const e = RN.editTask(db, { code, field: 'dept', value: 'المحتوى واللغة', by: 'rev1', at: '2026-12-19T09:10:00Z' });
t(e.changed && e.old === before && e.now === 'المحتوى واللغة', 'التعديل اشتغل والقيمة القديمة مسجلة');
const h = RN.history(db, code);
t(h.length === 1 && h[0].field === 'dept' && h[0].old_value === before, 'التاريخ فيه مين وامتى وقديم/جديد');
try { RN.editTask(db, { code, field: 'id', value: '1' }); t(false, 'حقل غير مسموح لازم يترفض'); } catch (err) { t(/غير مسموح/.test(err.message), 'حقل غير مسموح بيترفض: ' + err.message); }
// ٣) رفع لقطة: ملف على القرص + صف دليل صورة + hasImage
const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' + '0d0a2db4', 'hex').toString('base64');
const pr = RN.saveImage(db, { code, dataUrl: png, by: 'rev1', at: '2026-12-19T09:15:00Z', dir: TMP, screen_no: 12, button_no: 3 });
t(pr && pr.kind === 'file' && /\.png$/.test(pr.ref), 'صف الدليل اتسجل كصورة: ' + pr.ref);
t(fs.existsSync(path.join(TMP, pr.ref)), 'الملف موجود على القرص');
t(CG.hasImage(db, code) === true, 'hasImage بقى true — اللقطة مربوطة بالبند');
// ٣ب) تحصين proof_url: ممنوع يوجّه لدليل بند تاني
// 2026-12-27 (عزل): كان بيفترض إن في بند تاني في القاعدة — على قاعدة فيها بند واحد بس كان بيقع بنفس TypeError.
let otherRow = db.prepare("SELECT code FROM tasks WHERE code<>? LIMIT 1").get(code);
if (!otherRow) { seedNewTasks(['TST-RN-6']); otherRow = db.prepare("SELECT code FROM tasks WHERE code<>? LIMIT 1").get(code); }
if (!otherRow) { console.log('✗ مفيش بند تاني خالص — التيست محتاج فيكستشر إضافي'); process.exit(1); }
const other = otherRow.code;
db.prepare('INSERT INTO task_proofs(task_code,kind,ref,note,by,at,screen_no,button_no) VALUES(?,?,?,?,?,?,?,?)').run(other,'file','proofs/other.png','','x','2026-12-19T09:20:00Z',0,0);
let blocked = false; try { RN.editTask(db, { code, field: 'proof_url', value: 'proofs/other.png', by: 'rev1', at: '2026-12-19T09:21:00Z' }); } catch (e4) { blocked = /بند تاني/.test(e4.message); }
t(blocked, 'proof_url مش بيتوجّه لدليل بند تاني');
const own = RN.editTask(db, { code, field: 'proof_url', value: pr.ref, by: 'rev1', at: '2026-12-19T09:22:00Z' });
t(own.changed, 'proof_url بيقبل دليل نفس البند');
// ٤) البوابة: قبل اللقطة كان الإقفال بيترفض، وبعدها بيعدي
CG.install(db);
// 2026-12-19 (CI): التيست نفسه كان بيختار بندًا عليه دليل (صف الـproof_url المحصّن) وبيتوقع رفض الإقفال —
// فالرفض مش بيجي لأنه فيه لقطة. الصح: البند اللي بيتقفل لازم يكون من غير أي دليل.
const code2Row = db.prepare("SELECT code FROM tasks t WHERE status='جديدة' AND code<>? AND NOT EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code=t.code) LIMIT 1").get(code)
  || (seedNewTasks(['TST-RN-4', 'TST-RN-5']), db.prepare("SELECT code FROM tasks t WHERE status='جديدة' AND code<>? AND NOT EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code=t.code) LIMIT 1").get(code));
if (!code2Row) { console.log('✗ مفيش بند تاني من غير دليل — التيست محتاج فيكستشر إضافي'); process.exit(1); }
const code2 = code2Row.code;
let rejected = false; try { db.prepare("UPDATE tasks SET status='مكتملة' WHERE code=?").run(code2); } catch (e2) { rejected = true; }
t(rejected, 'بند تاني من غير لقطة: الإقفال اترفض');
let ok2 = true; try { db.prepare("UPDATE tasks SET status='مكتملة' WHERE code=?").run(code); } catch (e3) { ok2 = false; console.log('  (' + e3.message + ')'); }
t(ok2, 'البند اللي عليه لقطة: الإقفال عدّى');
// ٥) الباب الخلفي: تعديل الحالة من editTask بيمر على نفس البوابة
let viaEdit = false; try { RN.editTask(db, { code: code2, field: 'status', value: 'مكتملة', by: 'rev1', at: '2026-12-19T09:30:00Z' }); } catch (e5) { viaEdit = /لقطة شاشة|دليل معتمد/.test(e5.message); console.log('  (رفض editTask: ' + e5.message.slice(0, 70) + '…)'); }
t(viaEdit, 'editTask لتغيير الحالة لمقفول من غير لقطة = مرفوض بالبوابة');
const st2 = db.prepare('SELECT status FROM tasks WHERE code=?').get(code2).status;
t(st2 !== 'مكتملة', 'حالة البند ماتغيّرتش بعد الرفض (' + st2 + ')');
console.log((bad ? '✗ ' : '✓ ') + (n - bad) + '/' + n);
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
process.exit(bad ? 1 : 0);
