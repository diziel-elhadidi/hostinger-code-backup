'use strict';
// 2026-12-19 (قرار محمد): مفيش بند ياخد حالة مقفول/مكتملة من غير دليل معتمد مربوط بيه.
// البوابة على مستوى القاعدة (trigger) فبتغطي كل مسار: API، سكربت، استيراد — مش مسار واحد.
const CLOSED_STATUS = 'مكتملة';
const CLOSED_KINDS = ['proof', 'operational'];

const MSG = 'مفيش إغلاق من غير دليل معتمد: سجّل دليل على البند الأول (task_proofs) وبعدها اقفله';

const SQL = [
  "CREATE TRIGGER IF NOT EXISTS tasks_close_guard_upd BEFORE UPDATE OF status, proof_kind ON tasks " +
  "WHEN (NEW.status = '" + CLOSED_STATUS + "' OR NEW.proof_kind IN ('" + CLOSED_KINDS.join("','") + "')) " +
  "AND NOT EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code = NEW.code) " +
  "BEGIN SELECT RAISE(ABORT, '" + MSG + "'); END",
  "CREATE TRIGGER IF NOT EXISTS tasks_close_guard_ins BEFORE INSERT ON tasks " +
  "WHEN (NEW.status = '" + CLOSED_STATUS + "' OR NEW.proof_kind IN ('" + CLOSED_KINDS.join("','") + "')) " +
  "AND NOT EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code = NEW.code) " +
  "BEGIN SELECT RAISE(ABORT, '" + MSG + "'); END"
];

function install(db) { for (const s of SQL) db.exec(s); return SQL.length; }
function installed(db) { return db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='trigger' AND name IN ('tasks_close_guard_upd','tasks_close_guard_ins')").get().c; }

// البند مسموح يقفل؟ (نفس شرط الـtrigger — بيتستخدم في السكربت والتست)
function canClose(db, code) {
  const t = db.prepare('SELECT code, status, proof_kind FROM tasks WHERE code=?').get(code);
  if (!t) return { ok: false, why: 'البند مش موجود: ' + code };
  const n = db.prepare('SELECT COUNT(*) c FROM task_proofs WHERE task_code=?').get(code).c;
  if (!n) return { ok: false, why: MSG + ' — الكود ' + code };
  return { ok: true, proofs: n };
}

// اللي اتقفل من غير دليل: بيرجع «قيد التنفيذ» بسبب مكتوب ويسجل في audit
function reopenUnproven(db, opts) {
  const o = opts || {}; const dry = !!o.dry;
  const rows = db.prepare("SELECT code, status, proof_kind FROM tasks WHERE (proof_kind IN ('proof','operational') OR status=?) AND NOT EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code = tasks.code) ORDER BY code").all(CLOSED_STATUS);
  const reason = 'مقفول من غير دليل — رجع مفتوح';
  if (!dry) {
    const upd = db.prepare("UPDATE tasks SET status='قيد التنفيذ', proof_kind='none', review_state='مفتوح — مقفول من غير دليل' WHERE code=?");
    const tx = db.transaction ? db.transaction((list) => { for (const r of list) upd.run(r.code); }) : null;
    if (tx) tx(rows); else for (const r of rows) upd.run(r.code);
  }
  return { count: rows.length, codes: rows.map((r) => r.code), reason, dry };
}
module.exports = { install, installed, canClose, reopenUnproven, MSG, CLOSED_STATUS, CLOSED_KINDS };
