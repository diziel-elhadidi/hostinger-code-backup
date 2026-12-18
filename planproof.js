'use strict';
// planproof.js — سجل إثباتات بنود الخطة.
// إثباتات متعددة لكل بند + مراجعة لكل إثبات + حالتا الرفع + سجل القرارات.
// موديول مستقل: بياخد db و audit و now بالحقن. مفيش require للسيرفر ولا مسار قاعدة ثابت.

const STATES = ['منفذ', 'تحت الرفع', 'تم الرفع', 'مقفول'];
const KINDS = ['ملف', 'رابط'];
const CUTOFF = '2026-12-02T22:00:00Z';

function createPlanProof(opts) {
  const o = opts || {};
  const db = o.db;
  const audit = typeof o.audit === 'function' ? o.audit : function () {};
  const now = typeof o.now === 'function' ? o.now : function () { return new Date().toISOString(); };
  const cutoff = o.cutoff || CUTOFF;
  if (!db) throw new Error('planproof: db مطلوب');

  function ensure() {
    db.exec('CREATE TABLE IF NOT EXISTS plan_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, added_by TEXT, added_at TEXT NOT NULL, decision TEXT, reason TEXT, reviewed_by TEXT, reviewed_at TEXT)');
    db.exec('CREATE TABLE IF NOT EXISTS plan_upload (item_id INTEGER PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL, uploaded_at TEXT, fail_reason TEXT)');
    db.exec('CREATE TABLE IF NOT EXISTS plan_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, item_id INTEGER, at TEXT NOT NULL, source TEXT, msg_id TEXT, text TEXT, logged_at TEXT NOT NULL)');
  }
  ensure();

  function addProof(input) {
    const p = input || {};
    if (!p.itemId) throw new Error('addProof: itemId مطلوب');
    if (KINDS.indexOf(p.kind) < 0) throw new Error('addProof: kind لازم يكون ملف أو رابط');
    if (!p.ref || !String(p.ref).trim()) throw new Error('addProof: ref مطلوب');
    const at = now();
    const r = db.prepare('INSERT INTO plan_proofs (item_id, kind, ref, added_by, added_at) VALUES (?,?,?,?,?)')
      .run(p.itemId, p.kind, String(p.ref).trim(), p.by || null, at);
    audit(p.by || null, 'proof_add', 'plan', p.itemId, { kind: p.kind, ref: String(p.ref).trim() });
    return getProof(r.lastInsertRowid);
  }

  function getProof(id) {
    return db.prepare('SELECT * FROM plan_proofs WHERE id=?').get(id) || null;
  }

  function listProofs(itemId) {
    return db.prepare('SELECT * FROM plan_proofs WHERE item_id=? ORDER BY id').all(itemId);
  }

  function reviewProof(input) {
    const p = input || {};
    if (!p.proofId) throw new Error('reviewProof: proofId مطلوب');
    if (p.decision !== 'مقبول' && p.decision !== 'مرفوض') throw new Error('reviewProof: decision لازم مقبول أو مرفوض');
    if (p.decision === 'مرفوض' && !(p.reason && String(p.reason).trim())) throw new Error('reviewProof: الرفض لازم سبب');
    const row = getProof(p.proofId);
    if (!row) throw new Error('reviewProof: الإثبات مش موجود');
    const at = now();
    db.prepare('UPDATE plan_proofs SET decision=?, reason=?, reviewed_by=?, reviewed_at=? WHERE id=?')
      .run(p.decision, p.reason ? String(p.reason).trim() : null, p.by || null, at, p.proofId);
    audit(p.by || null, 'proof_review', 'plan', row.item_id, { proof: p.proofId, decision: p.decision });
    return getProof(p.proofId);
  }

  function acceptedCount(itemId) {
    const r = db.prepare("SELECT COUNT(*) c FROM plan_proofs WHERE item_id=? AND decision='مقبول'").get(itemId);
    return r ? r.c : 0;
  }

  function setUploadState(input) {
    const p = input || {};
    if (!p.itemId) throw new Error('setUploadState: itemId مطلوب');
    if (STATES.indexOf(p.state) < 0) throw new Error('setUploadState: حالة غير معروفة');
    const cur = db.prepare('SELECT * FROM plan_upload WHERE item_id=?').get(p.itemId);
    const from = cur ? cur.state : 'منفذ';
    const allowed = { 'منفذ': ['تحت الرفع'], 'تحت الرفع': ['تم الرفع', 'منفذ'], 'تم الرفع': ['مقفول'], 'مقفول': [] };
    if (allowed[from].indexOf(p.state) < 0) throw new Error('setUploadState: انتقال غير مسموح ' + from + ' → ' + p.state);
    if (p.state === 'مقفول' && acceptedCount(p.itemId) < 1) throw new Error('setUploadState: مفيش إقفال بدون إثبات مقبول');
    const at = now();
    const uploadedAt = p.state === 'تم الرفع' ? at : (cur && cur.uploaded_at) || null;
    const failReason = p.state === 'منفذ' && p.failReason ? String(p.failReason) : null;
    db.prepare('INSERT INTO plan_upload (item_id, state, updated_at, uploaded_at, fail_reason) VALUES (?,?,?,?,?) ON CONFLICT(item_id) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at, uploaded_at=excluded.uploaded_at, fail_reason=excluded.fail_reason')
      .run(p.itemId, p.state, at, uploadedAt, failReason);
    audit(p.by || null, 'upload_state', 'plan', p.itemId, { from: from, to: p.state });
    return getUpload(p.itemId);
  }

  function getUpload(itemId) {
    return db.prepare('SELECT * FROM plan_upload WHERE item_id=?').get(itemId) || null;
  }

  function logDecision(input) {
    const p = input || {};
    if (!p.code) throw new Error('logDecision: code مطلوب');
    if (!p.msgId) throw new Error('logDecision: رقم الرسالة مطلوب');
    const at = p.at || now();
    const r = db.prepare('INSERT INTO plan_decisions (code, item_id, at, source, msg_id, text, logged_at) VALUES (?,?,?,?,?,?,?)')
      .run(p.code, p.itemId || null, at, p.source || null, String(p.msgId), p.text || null, now());
    audit(p.by || null, 'decision_log', 'plan', p.itemId || null, { code: p.code, msg: p.msgId });
    return db.prepare('SELECT * FROM plan_decisions WHERE id=?').get(r.lastInsertRowid);
  }

  function listDecisions(itemId) {
    return db.prepare('SELECT * FROM plan_decisions WHERE (? IS NULL OR item_id=?) ORDER BY at DESC, id DESC').all(itemId || null, itemId || null);
  }

  function needsProofWarning(item) {
    const it = item || {};
    const created = it.createdAt || it.created_at || null;
    if (!created || String(created) < cutoff) return false;
    if (it.state === 'مقفول') return acceptedCount(it.id) < 1;
    if (it.state === 'منفذ' || it.state === 'تم الرفع') return acceptedCount(it.id) < 1;
    return false;
  }

  return {
    addProof: addProof,
    getProof: getProof,
    listProofs: listProofs,
    reviewProof: reviewProof,
    acceptedCount: acceptedCount,
    setUploadState: setUploadState,
    getUpload: getUpload,
    logDecision: logDecision,
    listDecisions: listDecisions,
    needsProofWarning: needsProofWarning,
    STATES: STATES.slice(),
    KINDS: KINDS.slice(),
    CUTOFF: cutoff
  };
}

module.exports = { createPlanProof: createPlanProof, STATES: STATES, KINDS: KINDS, CUTOFF: CUTOFF };
