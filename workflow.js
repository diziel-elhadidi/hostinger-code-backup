'use strict';
// workflow.js — شاشة «سير العمل»: جدول لكل بند وحالته من الدليل.
// المصدر قراءة فقط: dev_plan (البنود) وdev_plan_proof (الإثباتات). مفيش أي كتابة هنا.
// الحالة من الدليل: إثبات معتمد = «مقفول بدليل» · إثبات بانتظار المراجعة = «مستني مراجعة» · غير كده = «مفتوح».
// «بلا دليل» = البند ملوش أي إثبات مسجّل. «بيمنع الإطلاق» = بند على بوابة إطلاق ولسه مش مقفول بدليل.
// الشاشة بتعرض كل بنود dev_plan، والتحميل على دفعات (limit/offset) عشان الصفحة تفضل سريعة.
const OK = 'تمت المراجعة';
const WAIT = 'بانتظار المراجعة';
const ST_LABEL = { closed: 'مقفول بدليل', waiting: 'مستني مراجعة', open: 'مفتوح' };
const ST_RANK = { open: 0, waiting: 1, closed: 2 };
const FILTERS = ['all', 'nodoc', 'waiting', 'closed', 'blocking'];

const codeOf = (id) => 'PL-' + String(id).padStart(4, '0');

function statusOf(proofs) {
  let waiting = false;
  for (const p of proofs || []) {
    if (p.review_status === OK) return 'closed';
    if (p.review_status === WAIT) waiting = true;
  }
  return waiting ? 'waiting' : 'open';
}

// تطبيع بسيط للبحث: همزات الألف والياء والتاء المربوطة والمسافات
const norm = (s) => String(s == null ? '' : s).toLowerCase()
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

function proofsOf(D, id) {
  return D.db.prepare('SELECT id,plan_id,kind,title,url,name,mime,size,review_status,review_by,review_at,at,by FROM dev_plan_proof WHERE plan_id=? ORDER BY id DESC').all(+id)
    .map((p) => ({ id: p.id, kind: p.kind, title: p.title || p.name || p.url || '', url: p.url || '', name: p.name || '', mime: p.mime || '', size: p.size || 0, review_status: p.review_status, review_by: p.review_by || '', review_at: p.review_at || '', at: p.at || '', by: p.by || '' }));
}

function build(D, opts) {
  const o = opts || {};
  const filter = FILTERS.includes(o.filter) ? o.filter : 'all';
  const limit = Math.min(Math.max(parseInt(o.limit, 10) || 100, 1), 200);
  const offset = Math.max(parseInt(o.offset, 10) || 0, 0);
  const q = String(o.q == null ? '' : o.q).trim();
  const gateOf = typeof o.gateOf === 'function' ? o.gateOf : () => null;
  const gateLabel = o.gateLabel || {};

  const items = D.db.prepare('SELECT id,title,status,owner,owner_kind,note,gate,updated_at FROM dev_plan ORDER BY id').all();
  const proofs = D.db.prepare('SELECT id,plan_id,kind,title,url,name,review_status,at FROM dev_plan_proof ORDER BY id').all();
  let hist = [];
  try { hist = D.db.prepare('SELECT item_id, MAX(at) AS at FROM dev_plan_hist GROUP BY item_id').all(); } catch (e) { hist = []; }
  const histAt = Object.fromEntries(hist.map((x) => [x.item_id, x.at]));
  const byPlan = new Map();
  for (const p of proofs) { const a = byPlan.get(p.plan_id) || []; a.push(p); byPlan.set(p.plan_id, a); }

  const rows = items.map((r) => {
    const ps = byPlan.get(r.id) || [];
    const status = statusOf(ps);
    const gate = gateOf(r);
    const nOk = ps.filter((p) => p.review_status === OK).length;
    const nWait = ps.filter((p) => p.review_status === WAIT).length;
    const stamps = [r.updated_at, histAt[r.id]].concat(ps.map((p) => p.at)).filter(Boolean).sort();
    const lastProof = ps.length ? ps[ps.length - 1] : null;
    return {
      id: r.id, code: codeOf(r.id), title: r.title,
      status, status_label: ST_LABEL[status],
      owner: r.owner || '', owner_kind: r.owner_kind || '—',
      gate: gate || null, gate_label: gate ? (gateLabel[gate] || '') : '',
      blocking: !!gate && status !== 'closed',
      has_proof: ps.length > 0,
      updated_at: stamps.length ? stamps[stamps.length - 1] : (r.updated_at || ''),
      proofs: { n: ps.length, ok: nOk, waiting: nWait },
      last_proof: lastProof ? { id: lastProof.id, kind: lastProof.kind, title: lastProof.title || lastProof.name || lastProof.url || '', url: lastProof.url || '', name: lastProof.name || '', review_status: lastProof.review_status, at: lastProof.at || '' } : null,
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

module.exports = { build, statusOf, codeOf, proofsOf, ST_LABEL, FILTERS, OK, WAIT };
