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

// ============================================================================
// TENDER-CREATE-MISSING — العميل ينشئ مناقصة بنفسه من بوابته (كان في الشيت «ناقص»)
//   - مناقصته هو: issuer_party = طرفه، وبيشوفها في تاب المناقصات فورًا.
//   - خط سير واحد على الأقل، وكل خط لازم من/إلى — من غيرهم ٤٠٠ (مش صف ناقص).
//   - مفيش فلوس داخلية: العميل مايكتبش تكلفة ولا هامش — الأعمدة دي تفضل للعمليات.
//   - الإنشاء بيتسجل في tender_events، والتشغيل والمبيعات بيتبلّغوا.
// ============================================================================
const CREATE_STATUS = 'جديدة';
function newCode() {
  const base = 'TN-C-' + Date.now().toString(36).toUpperCase();
  let code = base, n = 0;
  while (D.db.prepare('SELECT 1 FROM tenders WHERE code=?').get(code)) { n++; code = base + '-' + n; if (n > 50) break; }
  return code;
}
function create(partyCode, u, b) {
  const code = String(partyCode || '').trim();
  if (!code) { const e = new Error('حسابك مش مربوط بطرف بعد.'); e.status = 409; throw e; }
  const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const body = b || {};
  const lanes = Array.isArray(body.lanes) ? body.lanes.slice(0, 50) : [];
  if (!lanes.length) throw bad('اكتب خط سير واحد على الأقل (من وإلى).');
  const clean = lanes.map((l, i) => ({
    seq: i + 1,
    from: String((l && (l.from || l.from_place)) || '').trim().slice(0, 120),
    to: String((l && (l.to || l.to_place)) || '').trim().slice(0, 120),
    truck_type: String((l && (l.truck_type || l.truck)) || '').trim().slice(0, 60) || null,
    cargo: String((l && l.cargo) || '').trim().slice(0, 120) || null,
    tons: l && l.tons != null && l.tons !== '' && isFinite(+l.tons) ? +l.tons : null,
    trips: l && l.trips != null && l.trips !== '' && isFinite(+l.trips) ? +l.trips : null,
  }));
  const missing = clean.find((l) => !l.from || !l.to);
  if (missing) throw bad('خط السير رقم ' + missing.seq + ' ناقص — يجب أن إدخال «من» و«إلى».');
  const title = String(body.title || '').trim().slice(0, 160) || (clean[0].from + ' ← ' + clean[0].to);
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(String(body.deadline || '')) ? String(body.deadline) : null;
  const tcode = newCode();
  const at = D.now();
  const by = String((u && u.username) || '');
  D.tx(() => {
    D.db.prepare('INSERT INTO tenders(code,ref_no,title,issuer,issuer_party,status,deadline,scope_desc,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(tcode, 'CL-' + tcode, title, 'العميل', code, CREATE_STATUS, deadline, String(body.scope_desc || '').slice(0, 400) || null, at);
    for (const l of clean) {
      D.db.prepare('INSERT INTO tender_items(tender,seq,from_place,to_place,truck_type,cargo,tons,trips,awarded,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(tcode, l.seq, l.from, l.to, l.truck_type, l.cargo, l.tons, l.trips, 0, at);
    }
  });
  // حدث الإنشاء في سجل المناقصة (tenders.log مش مُصدَّر — بنكتب الحدث مباشرة بنفس الأعمدة)
  try { D.db.prepare('INSERT INTO tender_events(tender,kind,note,by,at) VALUES(?,?,?,?,?)').run(tcode, 'created', 'أنشأها العميل من بوابته', String((u && u.username) || ''), at); } catch (e) { }
  try {
    const NT = require('./notify'); const ids = NT.staff(['admin', 'sales_mgr', 'ops']);
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'مناقصة جديدة من عميل', title_en: 'New client tender', body: 'العميل ' + code + ' أنشأ مناقصة ' + tcode + ' — ' + title + '.', body_en: 'Client ' + code + ' created tender ' + tcode + '.', url: '/staff/#/tenders/' + encodeURIComponent(tcode), tag: tcode, type: 'tenders' }));
  } catch (e) { require('./procsafe').note('swallowed_notify:tender-create', e, { where: 'clienttenders.create' }); }
  try { D.audit(by, 'client_tender_create', 'tenders', tcode, { party: code, lanes: clean.length, deadline }); } catch (e) { }
  return { ok: true, code: tcode, status: CREATE_STATUS, lanes: clean.length, title, deadline };
}

module.exports = { openList, closedList, listFor, cardFor, tab, rowsOf, lanesOf, daysLeft, create };
