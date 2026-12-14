'use strict';
// 2026-12-14: المراجعة على المهام — ٤ أعمدة على tasks + سجل task_review append-only (مفيش تعديل ولا حذف).
const D = require('./db');
try {
  for (const c of ['reviewer_name TEXT', 'reviewed_at TEXT', 'checklist_result TEXT', 'review_note TEXT', 'review_state TEXT']) { try { D.db.exec('ALTER TABLE tasks ADD COLUMN ' + c); } catch (e) {} }
  D.db.exec("CREATE TABLE IF NOT EXISTS task_review (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, task_id INTEGER, task_code TEXT, reviewer TEXT, checklist_result TEXT, note TEXT, by_user TEXT)");
  try { D.db.prepare("UPDATE tasks SET review_state='متراجعتش' WHERE COALESCE(review_state,'')=''").run(); } catch (e) {}
} catch (e) { console.error('taskreview migrate:', (e && e.message) || e); }
// المراجع مينفعش يكون صاحب المهمة: اللي أنشأها أو المكلّف بيها أو نفس المستخدم اللي بيسجّل
function guard(ex, patch, u) {
  const touched = ['reviewer_name', 'checklist_result', 'review_note'].some((k) => k in patch);
  if (!touched) return null;
  const rv = String(patch.reviewer_name != null ? patch.reviewer_name : (ex.reviewer_name || '')).trim();
  if (!rv) return null;
  const clash = [String(ex.created_by || '').trim(), String(ex.assignee || '').trim(), String((u && u.username) || '').trim()].filter(Boolean);
  if (clash.includes(rv)) return { status: 409, message: 'المراجع مينفعش يكون اللي أنشأ المهمة ولا المكلّف بيها ولا نفس المستخدم اللي بيسجّل المراجعة: ' + rv };
  return null;
}
function after(ex, patch, u) {
  const rv = String(patch.reviewer_name != null ? patch.reviewer_name : '').trim();
  if (!rv) return null;
  const nowIso = new Date().toISOString();
  const cr = String(patch.checklist_result != null ? patch.checklist_result : (ex.checklist_result || '')).trim();
  const note = String(patch.review_note != null ? patch.review_note : (ex.review_note || '')).trim();
  try { D.db.prepare("UPDATE tasks SET reviewed_at=?, review_state='اتمراجعت' WHERE id=?").run(nowIso, ex.id); } catch (e) {}
  try { D.db.prepare('INSERT INTO task_review(at,task_id,task_code,reviewer,checklist_result,note,by_user) VALUES(?,?,?,?,?,?,?)').run(nowIso, ex.id, ex.code || null, rv, cr || null, note || null, (u && u.username) || null); } catch (e) {}
  return { reviewed_at: nowIso };
}
module.exports = { guard, after };
