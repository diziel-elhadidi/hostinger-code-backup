'use strict';
// workflow.js — شاشة «سير العمل»: جدول لكل بند وحالته من الدليل.
// المصدر الوحيد للبنود والدليل هو جدول tasks (البنود اللي auto_key بتاعها plan:<رقم>) — قرار المالك 19 ديسمبر:
// dev_plan مرجع خطة، وdev_plan_proof سجل تاريخي، ومفيش شاشة بتقرا منهم مباشرة.
// الحالة من tasks.proof_kind:
//   none → «مفتوح» · pending_review → «مستني مراجعة» · pending_approval → «مستني اعتماد»
//   proof → «مقفول بدليل» · operational → «مقفول بلا دليل واضح»
// «بلا دليل» = مفيش أي إثبات مسجّل. «بيمنع الإطلاق» = بند على بوابة إطلاق ولسه مش مقفول بدليل.
// الشاشة قراءة فقط، والتحميل على دفعات (limit/offset) عشان الصفحة تفضل سريعة.
const ST_LABEL = { closed: 'مقفول بدليل', waiting: 'مستني مراجعة', open: 'مفتوح' };
const KIND_LABEL = { proof: 'مقفول بدليل', operational: 'مقفول بلا دليل واضح', pending_review: 'مستني مراجعة', pending_approval: 'مستني اعتماد' };
const ST_RANK = { open: 0, waiting: 1, closed: 2 };
const FILTERS = ['all', 'nodoc', 'waiting', 'closed', 'blocking'];
const KINDS = ['none', 'pending_review', 'pending_approval', 'proof', 'operational'];

const codeOf = (id) => 'PL-' + String(id).padStart(4, '0');

// الحالة من نوع الدليل المسجّل على البند
function stateOf(kind, realProofs) {
  const k = KINDS.includes(String(kind)) ? String(kind) : 'none';
  // 2026-12-19 (قرار محمد): الحقل لوحده ميعملش «مقفول» — لازم دليل مسجّل فعلاً (صف في task_proofs)
  if (!(+realProofs > 0)) return 'open';
  if (k === 'proof' || k === 'operational') return 'closed';
  if (k === 'pending_review' || k === 'pending_approval') return 'waiting';
  return 'open';
}

const hasProof = (kind) => ['proof', 'operational', 'pending_review', 'pending_approval'].includes(String(kind));

// تطبيع بسيط للبحث: همزات الألف والياء والتاء المربوطة والمسافات
const norm = (s) => String(s == null ? '' : s).toLowerCase()
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

function proofsOf(D, id) {
  const r = D.db.prepare("SELECT code,proof_kind,proof_url,proof_at,review_state,reviewer_name,reviewed_at,review_note,approved_by,approved_at,approval_note,reject_reason,origin_ref FROM tasks WHERE auto_key=?").get('plan:' + (+id));
  if (!r) return [];
  const k = String(r.proof_kind || 'none');
  if (!hasProof(k)) return [];
  return [{
    id: r.origin_ref || '', kind: String(r.proof_url || '').startsWith('http') ? 'url' : 'file',
    title: r.proof_url || (r.origin_ref || ''), url: String(r.proof_url || '').startsWith('http') ? r.proof_url : '',
    name: String(r.proof_url || '').startsWith('http') ? '' : (r.proof_url || ''), mime: '', size: 0,
    review_status: KIND_LABEL[k], review_by: r.reviewer_name || r.approved_by || '', review_at: r.reviewed_at || r.approved_at || '',
    at: r.proof_at || '', by: r.review_note || r.approval_note || r.reject_reason || ''
  }];
}

function build(D, opts) {
  const o = opts || {};
  const filter = FILTERS.includes(o.filter) ? o.filter : 'all';
  const limit = Math.min(Math.max(parseInt(o.limit, 10) || 100, 1), 200);
  const offset = Math.max(parseInt(o.offset, 10) || 0, 0);
  const q = String(o.q == null ? '' : o.q).trim();
  const gateOf = typeof o.gateOf === 'function' ? o.gateOf : () => null;
  const gateLabel = o.gateLabel || {};

  const items = D.db.prepare("SELECT code,auto_key,title,status,priority,dept,assignee,details,(SELECT COUNT(*) FROM task_proofs q WHERE q.task_code=tasks.code) AS real_proofs,proof_kind,proof_url,proof_at,review_state,reviewer_name,reviewed_at,approved_by,approved_at,review_note,approval_note,reject_reason,origin_ref,updated_at,plan_item FROM tasks WHERE auto_key LIKE 'plan:%'").all();

  const rows = items.map((r) => {
    const kind = KINDS.includes(String(r.proof_kind)) ? String(r.proof_kind) : 'none';
    const status = stateOf(kind, r.real_proofs);
    const gate = gateOf({ title: r.title, note: r.details, gate: null });
    const stamps = [r.updated_at, r.proof_at, r.reviewed_at, r.approved_at].filter(Boolean).sort();
    return {
      id: Number(r.plan_item || String(r.auto_key).replace('plan:', '')),
      code: r.code || codeOf(r.plan_item), title: r.title,
      status, status_label: KIND_LABEL[kind] || ST_LABEL[status],
      proof_kind: kind,
      owner: r.assignee || '', owner_kind: r.dept || '—',
      gate: gate || null, gate_label: gate ? (gateLabel[gate] || '') : '',
      blocking: !!gate && status !== 'closed',
      has_proof: hasProof(kind),
      updated_at: stamps.length ? stamps[stamps.length - 1] : (r.updated_at || ''),
      proofs: { n: hasProof(kind) ? 1 : 0, ok: kind === 'proof' ? 1 : 0, waiting: status === 'waiting' ? 1 : 0 },
      last_proof: hasProof(kind) ? { id: r.origin_ref || '', kind: String(r.proof_url || '').startsWith('http') ? 'url' : 'file', title: r.proof_url || r.origin_ref || '', url: String(r.proof_url || '').startsWith('http') ? r.proof_url : '', name: String(r.proof_url || '').startsWith('http') ? '' : (r.proof_url || ''), review_status: KIND_LABEL[kind], at: r.proof_at || '' } : null,
      task_status: r.status || '', priority: r.priority || '', review_state: r.review_state || '',
      approved_by: r.approved_by || '', approved_at: r.approved_at || '', reviewer_name: r.reviewer_name || '', reviewed_at: r.reviewed_at || ''
    };
  });

  const counts = { total: rows.length, with_proof: 0, no_proof: 0, waiting: 0, closed: 0, open: 0, blocking: 0 };
  for (const r of rows) { counts[r.status]++; if (r.blocking) counts.blocking++; if (r.has_proof) counts.with_proof++; else counts.no_proof++; }

  const pass = (r) => filter === 'all' ? true : filter === 'blocking' ? r.blocking : filter === 'nodoc' ? !r.has_proof : filter === 'waiting' ? r.status === 'waiting' : filter === 'closed' ? r.status === 'closed' : true;
  let list = rows.filter(pass);
  if (q) {
    const qn = norm(q);
    const digits = q.replace(/^pl[-\s]*/i, '').replace(/\D/g, '');
    list = list.filter((r) => {
      if (digits && String(r.id) === String(Number(digits))) return true;
      if (qn && norm(r.code).includes(qn)) return true;
      return !!qn && norm(r.title).includes(qn);
    });
  }
  list.sort((a, b) => (ST_RANK[a.status] - ST_RANK[b.status]) || (a.id - b.id));

  const matched = list.length;
  const page = list.slice(offset, offset + limit);
  const next = offset + page.length;
  return { filter, q, counts, matched, offset, limit, shown: page.length, next_offset: next < matched ? next : null, rows: page, read_at: new Date().toISOString() };
}

module.exports = { build, stateOf, codeOf, proofsOf, ST_LABEL, KIND_LABEL, FILTERS, KINDS, hasProof };
