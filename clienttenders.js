'use strict';
// ============================================================================
// clienttenders.js — المناقصات في تطبيق العميل (بند 2663 CLIENT-TENDERS-TAB)
//
// «المناقصات في تطبيق العميل تحت طلب جديد»: تاب جوه «طلب جديد» بيعرض مناقصات
// العميل نفسه (اللي هو جهة إصدارها) وحالتها ومواعيدها وبنودها — **قراءة بس**.
//
// قيود محمد: مفيش تكلفة ولا هامش ولا سعر مورد في أي رد للعميل. البند بياخد
// من صف المناقصة الحقول المسموحة بس، وبيدّي `price_total` (قيمة مناقصته هو) لما
// يكون من حقه يشوف الأرقام — غير كده مفيش أرقام خالص.
// ============================================================================
const D = require('./db');

// مصدر واحد للحالات: `tenders.js` (مش قايمة تانية هنا)
const openList = () => { try { return require('./tenders').OPEN || []; } catch (e) { return []; } };
const closedList = () => { try { return require('./tenders').CLOSED || []; } catch (e) { return []; } };
const SAFE = ['code', 'ref_no', 'title', 'issuer', 'channel', 'announced_at', 'deadline', 'deadline_time', 'opening_at', 'scope_desc', 'status', 'result_at', 'award_note', 'lose_reason', 'contract'];

function rowsOf(partyCode) {
  const code = String(partyCode || '').trim();
  if (!code) return [];
  try { return D.db.prepare('SELECT * FROM tenders WHERE issuer_party=? ORDER BY id DESC').all(code); } catch (e) { return []; }
}
function daysLeft(deadline) {
  if (!deadline) return null;
  try {
    const d = new Date(String(deadline).slice(0, 10) + 'T23:59:59');
    return Math.round((d.getTime() - Date.now()) / 86400000);
  } catch (e) { return null; }
}
function lanesOf(code) {
  try {
    return D.db.prepare('SELECT seq, from_place, to_place, truck_type, cargo, tons, trips, awarded FROM tender_items WHERE tender=? ORDER BY seq, id').all(String(code))
      .map((x) => ({ seq: x.seq, from: x.from_place || '', to: x.to_place || '', truck_type: x.truck_type || '', cargo: x.cargo || '', tons: x.tons == null ? null : +x.tons, trips: x.trips == null ? null : +x.trips, awarded: +x.awarded === 1 }));
  } catch (e) { return []; }
}
function safeOf(t, seeMoney) {
  const o = {};
  for (const k of SAFE) if (t[k] !== undefined) o[k] = t[k];
  o.days_left = daysLeft(t.deadline);
  o.late = o.days_left != null && o.days_left < 0 && openList().includes(String(t.status || ''));
  o.open = openList().includes(String(t.status || ''));
  o.lanes = lanesOf(t.code);
  o.lanes_count = o.lanes.length;
  try { o.docs_count = Number(D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='tenders' AND ref_code=?").get(String(t.code)).c) || 0; } catch (e) { o.docs_count = 0; }
  // قيمة مناقصته هو — لما يكون من حقه يشوف الأرقام. مفيش تكلفة ولا هامش ولا سعر مورد أبدًا.
  if (seeMoney && t.price_total != null) o.price_total = +t.price_total;
  return o;
}

// قايمة مناقصات العميل (تاب «المناقصات» تحت «طلب جديد»)
function listFor(partyCode, opts) {
  const seeMoney = !!(opts && opts.accounts);
  const all = rowsOf(partyCode).map((t) => safeOf(t, seeMoney));
  const open = all.filter((t) => t.open);
  return {
    available: true,          // التاب موجود دايمًا جوه «طلب جديد»
    total: all.length,
    open_count: open.length,
    late_count: open.filter((t) => t.late).length,
    items: all,
  };
}

// تفاصيل مناقصة — للعميل صاحبها بس
function cardFor(partyCode, code) {
  const c = String(code || '').trim();
  const t = rowsOf(partyCode).find((r) => String(r.code).toUpperCase() === c.toUpperCase());
  if (!t) return null;
  const out = safeOf(t, false);
  out.events = (() => { try { return require('./tenders').card(t.code, () => { throw new Error('nf'); }).events || []; } catch (e) { return []; } })();
  out.docs = (() => { try { return D.db.prepare("SELECT id,kind,name,size,created_at FROM attachments WHERE entity='tenders' AND ref_code=? ORDER BY id DESC").all(t.code); } catch (e) { return []; } })();
  return out;
}

// علامة التاب في رد الرئيسية
function tab(partyCode) {
  const l = listFor(partyCode, {});
  return { available: true, open_count: l.open_count, late_count: l.late_count };
}

module.exports = { openList, closedList, listFor, cardFor, tab, rowsOf, lanesOf, daysLeft };
