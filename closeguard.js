'use strict';
// 2026-12-19 (قرار محمد): مفيش بند ياخد حالة مقفول/مكتملة من غير **لقطة شاشة** مربوطة بالبند نفسه.
// دليل نصي أو لينك لوحده ميعملش إقفال. البوابة على مستوى القاعدة (trigger) فبتغطي كل المسارات.
const CLOSED_STATUS = 'مكتملة';
const CLOSED_KINDS = ['proof', 'operational'];
const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'avif'];

const MSG_NO_PROOF = 'مفيش إغلاق من غير دليل معتمد: سجّل دليل على البند الأول (task_proofs) وبعدها اقفله';
const MSG_NO_SHOT = 'مفيش إغلاق من غير لقطة شاشة: دليل نصي أو لينك مش كفاية — ارفع صورة مربوطة بالبند (task_proofs kind=file وامتداد صورة، أو dev_plan_proof mime=image/*)';

// شرط «فيه لقطة شاشة» — نص SQL واحد يستخدمه الـtrigger والفحص في JS
const IMG_SQL = "((EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code = %C% AND lower(q.kind)='file' AND (" +
  IMG_EXT.map((e) => "lower(q.ref) LIKE '%." + e + "'").join(' OR ') + ")))" +
  " OR (EXISTS (SELECT 1 FROM dev_plan_proof p WHERE p.task_code = %C% AND lower(COALESCE(p.mime,'')) LIKE 'image/%')))";
const ANY_SQL = "(EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code = %C%))";
const body = (cond) => "WHEN (NEW.status = '" + CLOSED_STATUS + "' OR NEW.proof_kind IN ('" + CLOSED_KINDS.join("','") + "')) AND NOT " + cond;

const TRIGGERS = [
  ['tasks_close_guard_upd', 'BEFORE UPDATE OF status, proof_kind ON tasks', body(IMG_SQL.replace(/%C%/g, 'NEW.code')), MSG_NO_SHOT],
  ['tasks_close_guard_ins', 'BEFORE INSERT ON tasks', body(IMG_SQL.replace(/%C%/g, 'NEW.code')), MSG_NO_SHOT],
  // بوابة أساسية: أي دليل خالص (تتنفّذ الأول، فبتطلع رسالة أوضح لو مفيش دليل أصلًا)
  ['tasks_proof_guard_upd', 'BEFORE UPDATE OF status, proof_kind ON tasks', body(ANY_SQL.replace(/%C%/g, 'NEW.code')), MSG_NO_PROOF],
  ['tasks_proof_guard_ins', 'BEFORE INSERT ON tasks', body(ANY_SQL.replace(/%C%/g, 'NEW.code')), MSG_NO_PROOF]
];

function install(db) {
  let n = 0;
  for (const [name, when, cond, msg] of TRIGGERS) {
    db.exec('DROP TRIGGER IF EXISTS ' + name);
    db.exec('CREATE TRIGGER ' + name + ' ' + when + ' ' + cond + " BEGIN SELECT RAISE(ABORT, '" + msg + "'); END");
    n++;
  }
  return n;
}
function installed(db) { return db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='trigger' AND name LIKE 'tasks_%guard_%'").get().c; }

function hasImage(db, code) {
  const q = db.prepare('SELECT ' + IMG_SQL.replace(/%C%/g, '?') + ' AS ok');
  return !!(q.get(code) || {}).ok;
}
function canClose(db, code) {
  const t = db.prepare('SELECT code, status, proof_kind FROM tasks WHERE code=?').get(code);
  if (!t) return { ok: false, why: 'البند مش موجود: ' + code };
  const any = db.prepare('SELECT ' + ANY_SQL.replace(/%C%/g, '?') + ' AS ok').get(code);
  const noProof = !(any && any.ok), noShot = !hasImage(db, code);
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const _g = require('./warngate').gate('closeguard', noProof || noShot, code, { no_proof: noProof, no_shot: noShot });
  if (_g.ok === false) {
    if (noProof) return { ok: false, why: MSG_NO_PROOF + ' — الكود ' + code };
    return { ok: false, why: MSG_NO_SHOT + ' — الكود ' + code };
  }
  return { ok: true, mode: _g.mode, would_block: !!_g.would_block };
}

function reopenUnproven(db, opts) {
  const o = opts || {}; const dry = !!o.dry;
  const rows = db.prepare("SELECT code, status, proof_kind FROM tasks WHERE (proof_kind IN ('proof','operational') OR status=?) AND NOT " + ANY_SQL.replace(/%C%/g, 'tasks.code') + ' ORDER BY code').all(CLOSED_STATUS);
  const reason = 'مقفول من غير دليل — رجع مفتوح';
  if (!dry) {
    const upd = db.prepare("UPDATE tasks SET status='قيد التنفيذ', proof_kind='none', review_state='مفتوح — مقفول من غير دليل' WHERE code=?");
    for (const r of rows) upd.run(r.code);
  }
  return { count: rows.length, codes: rows.map((r) => r.code), reason, dry };
}
module.exports = { install, installed, hasImage, canClose, reopenUnproven, MSG_NO_PROOF, MSG_NO_SHOT, CLOSED_STATUS, CLOSED_KINDS, IMG_EXT };
