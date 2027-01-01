'use strict';
// 2026-12-19 (طلب محمد): سلسلة الاعتماد — القواعد في مكان واحد، والسيرفر والسكربت والتست بيقروا منها نفس الحاجة.
// بلا دليل → بانتظار مراجعة كلود → بانتظار اعتماد المالك → مكتملة بدليل. والرفض بيرجّع البند «قيد التنفيذ» بسببه.
const REVIEWER_ROLES = ['admin', 'executive'];
const LABEL = { submit: 'إرسال للمراجعة', review: 'مراجعة', approve: 'اعتماد', reject: 'رفض' };
const KIND_LABEL = { none: 'بلا دليل', pending_review: 'بانتظار مراجعة كلود', pending_approval: 'بانتظار اعتماد المالك', proof: 'معتمد بدليل' };

function err(code, msg) { const e = new Error(msg); e.pf = code; return e; }
function isReviewer(role) { return REVIEWER_ROLES.includes(String(role || '')); }
function kindOf(row) { return String((row && row.proof_kind) || 'none'); }
function inReviewQueue(row) { return kindOf(row) === 'pending_review'; }

function allowedActions(row, role) {
  const cur = kindOf(row); const out = [];
  if (cur === 'none' || cur === 'pending_review') out.push('submit');
  if (isReviewer(role)) {
    if (cur === 'pending_review') out.push('review', 'reject');
    if (cur === 'pending_approval') out.push('approve', 'reject');
  }
  return out;
}

function apply(row, o) {
  const opt = o || {};
  const act = String(opt.action || '');
  const note = String(opt.note || '').trim();
  const ev = String(opt.evidence || '').trim();
  const role = String(opt.role || '');
  const who = String(opt.who || '');
  const at = String(opt.at || '');
  const cur = kindOf(row);
  if (!LABEL[act]) throw err('bad', 'فعل غير معروف');
  if (['review', 'approve', 'reject'].includes(act) && !isReviewer(role)) throw err('forbidden', 'المراجعة والاعتماد للإدارة التنفيذية فقط');
  if (!allowedActions(row, role).includes(act)) throw err('bad', 'البند مش في مرحلة تسمح بـ«' + LABEL[act] + '»');
  let set;
  if (act === 'submit') {
    if (!ev && !note) throw err('bad', 'الدليل مطلوب: لينك أو ملاحظة');
    set = { proof_kind: 'pending_review', proof_url: ev || String(row.proof_url || ''), proof_at: at, review_state: 'بانتظار المراجعة' };
  } else if (act === 'review') {
    if (!note) throw err('bad', 'المراجعة لازم تتكتب: الدليل اتراجع إزاي');
    set = { proof_kind: 'pending_approval', review_state: 'اتمراجعت', reviewer_name: who, reviewed_at: at, review_note: note };
  } else if (act === 'approve') {
    set = { proof_kind: 'proof', status: 'مكتملة', approved_by: who, approved_at: at, approval_note: note };
  } else {
    if (!note) throw err('bad', 'سبب الرفض مطلوب');
    set = { proof_kind: 'none', status: 'قيد التنفيذ', review_state: 'مرفوضة', reject_reason: note };
  }
  return { set, from: cur, to: String(set.proof_kind), label: LABEL[act], audit: { from: cur, to: String(set.proof_kind), by: who, at, note: note.slice(0, 300), evidence: ev.slice(0, 300) } };
}
module.exports = { REVIEWER_ROLES, LABEL, KIND_LABEL, allowedActions, apply, isReviewer, kindOf, inReviewQueue };
