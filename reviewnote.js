'use strict';
// 2026-12-19 (قرار محمد): المراجع يعلّق ويعدّل ويرفع لقطة — والملاحظات والتعديلات تتحفظ للأبد باسم كاتبها ووقتها.
const fs = require('fs'), path = require('path');
const EDIT_FIELDS = ['dept', 'status', 'details', 'priority', 'assignee', 'proof_url', 'screen_no', 'button_no'];
const IMG_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

function ensure(db) {
  db.exec("CREATE TABLE IF NOT EXISTS task_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, task_code TEXT NOT NULL, body TEXT NOT NULL, by TEXT, at TEXT)");
  db.exec("CREATE TABLE IF NOT EXISTS task_edits (id INTEGER PRIMARY KEY AUTOINCREMENT, task_code TEXT NOT NULL, field TEXT NOT NULL, old_value TEXT, new_value TEXT, by TEXT, at TEXT)");
  db.exec("CREATE INDEX IF NOT EXISTS ix_task_notes_code ON task_notes(task_code)");
  db.exec("CREATE INDEX IF NOT EXISTS ix_task_edits_code ON task_edits(task_code)");
  return 2;
}
function addNote(db, o) {
  const code = String((o && o.code) || '').trim(), body = String((o && o.body) || '').trim(), by = String((o && o.by) || '').trim(), at = String((o && o.at) || '');
  if (!code) throw new Error('كود البند مطلوب');
  if (!body) throw new Error('الملاحظة فاضية');
  if (!db.prepare('SELECT 1 FROM tasks WHERE code=?').get(code)) throw new Error('البند مش موجود: ' + code);
  const r = db.prepare('INSERT INTO task_notes(task_code, body, by, at) VALUES(?,?,?,?)').run(code, body.slice(0, 4000), by, at);
  return db.prepare('SELECT * FROM task_notes WHERE id=?').get(Number(r.lastInsertRowid));
}
function listNotes(db, code) { return db.prepare('SELECT * FROM task_notes WHERE task_code=? ORDER BY id').all(String(code || '')); }
function editTask(db, o) {
  const code = String((o && o.code) || '').trim(), field = String((o && o.field) || '').trim();
  const val = o && o.value == null ? '' : String(o.value);
  const by = String((o && o.by) || '').trim(), at = String((o && o.at) || '');
  if (!EDIT_FIELDS.includes(field)) throw new Error('حقل غير مسموح للتعديل: ' + field);
  const t = db.prepare('SELECT * FROM tasks WHERE code=?').get(code);
  if (!t) throw new Error('البند مش موجود: ' + code);
  const old = t[field] == null ? '' : String(t[field]);
  // 2026-12-19 (تحصين): ممنوع توجيه proof_url لدليل بند تاني — المرجع لازم يكون فاضي أو بتاع نفس البند
  if (field === 'proof_url' && val) {
    const other = db.prepare('SELECT task_code FROM task_proofs WHERE ref=? LIMIT 1').get(val) || db.prepare('SELECT task_code FROM dev_plan_proof WHERE url=? LIMIT 1').get(val);
    if (other && String(other.task_code || '') && String(other.task_code) !== code) throw new Error('الدليل ده تابع لبند تاني (' + other.task_code + ') — ممنوع يتربط بالبند ده');
  }

  if (old === val) return { changed: false, field, old, now: val };
  db.prepare('UPDATE tasks SET ' + field + '=?, updated_at=? WHERE code=?').run(val, at, code);   // البوابة على القاعدة بتمنع الإقفال من غير لقطة
  db.prepare('INSERT INTO task_edits(task_code, field, old_value, new_value, by, at) VALUES(?,?,?,?,?,?)').run(code, field, old, val, by, at);
  return { changed: true, field, old, now: val };
}
function history(db, code) { return db.prepare('SELECT * FROM task_edits WHERE task_code=? ORDER BY id').all(String(code || '')); }
function saveImage(db, o) {
  const code = String((o && o.code) || '').trim(), dataUrl = String((o && o.dataUrl) || '');
  const by = String((o && o.by) || '').trim(), at = String((o && o.at) || ''), dir = String((o && o.dir) || '');
  const m = dataUrl.match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
  if (!m) throw new Error('الملف مش صورة صالحة (data URL مطلوب)');
  const ext = IMG_EXT[m[1].toLowerCase()];
  if (!ext) throw new Error('نوع صورة غير مدعوم: ' + m[1]);
  if (!db.prepare('SELECT 1 FROM tasks WHERE code=?').get(code)) throw new Error('البند مش موجود: ' + code);
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) throw new Error('الصورة أكبر من ٦ ميجا');
  const name = String(code).replace(/[^\w.-]/g, '_') + '-' + Date.now() + '.' + ext;
  fs.mkdirSync(path.join(dir, 'proofs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'proofs', name), buf);
  const ref = 'proofs/' + name;
  const r = db.prepare('INSERT INTO task_proofs(task_code, kind, ref, note, by, at, screen_no, button_no) VALUES(?,?,?,?,?,?,?,?)').run(code, 'file', ref, String((o && o.note) || 'لقطة شاشة'), by, at, Number(o && o.screen_no) || 0, Number(o && o.button_no) || 0);
  return db.prepare('SELECT * FROM task_proofs WHERE id=?').get(Number(r.lastInsertRowid));
}
module.exports = { ensure, addNote, listNotes, editTask, history, saveImage, EDIT_FIELDS };
