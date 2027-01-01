'use strict';
/* ============================================================================
   expbearer.js — UJ-EXP-07 (بند ٧٩): «مين يتحمل المصروف»
   ----------------------------------------------------------------------------
   المطلوب: مسؤول افتراضي لكل نوع مصروف · تحويل المسؤولية لطرف تاني بموافقة ·
   سجل مين حوّل لمين وامتى · والمصروف يتحسب في حساب مين يبقى واضح في الشاشة والـAPI.

   قواعد التنفيذ:
   - الوحدة هي الرحلة: كل مسار هنا بياخد كود النقلة (operation) أو كود المصروف،
     وملخص «مين يتحمل» بيتجمّع على مستوى النقلة الواحدة.
   - مفيش قيد مالي جديد: التحويل بيغيّر «على حساب مين» ويسجّل الحركة، ومابيدفعش ولا بيقيّد.
   - الموافقة: دور مالي معتمد (moneyroles) ومش اللي طلب. والتحويل على طرف تاني
     (عميل/مورد) محتاج إقرار الطرف ده موثّق — من غيره مرفوض.
   - القيم المخزّنة («على العميل» / «على الشركة» / «على المورد») من مصدر واحد: roadexp.BEARERS.
   ============================================================================ */
const D = require('./db');
const R = require('./roadexp');
const MR = require('./moneyroles');

const BEARERS = R.BEARERS;                       // على العميل · على الشركة · على المورد
const ROAD = R.ROAD_CATS;                         // كارتة الطريق · بوابات · موازين
const DEF_ROAD = 'على العميل';   // EXPENSES-ON-CLIENT (تصحيح محمد ١ يناير ٢٠٢٧ · ٣٢٨٧٦٤٩٦٧): المصاريف تفضل على العميل ما لم يتفق على غير ذلك.                     // تلميح حقل «مين يتحمل البند» في meta.js: مصاريف الطريق افتراضي على العميل
const DEF_OTHER = 'على الشركة';
const OPEN = 'بانتظار الموافقة';
const ACCEPTED = 'مقبول';
const REJECTED = 'مرفوض';
const DEAD = ['مرفوض', 'ملغى', 'ملغاة', 'ملغيه'];
const APPROVE_ROLES = Array.from(new Set([].concat(MR.FINANCE, MR.APPROVE)));   // مصدر واحد لأدوار المال
const STAFF = Array.from(new Set([].concat(MR.FINANCE, MR.APPROVE, MR.READ, MR.TRANSFER_SEE, ['operations', 'ops_mgr', 'reports', 'sales', 'sales_mgr'])));

D.db.exec(`CREATE TABLE IF NOT EXISTS expense_bearer_defaults (
  category   TEXT PRIMARY KEY,
  bearer     TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS expense_bearer_transfers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  expense       TEXT NOT NULL,
  operation     TEXT,
  from_bearer   TEXT NOT NULL,
  to_bearer     TEXT NOT NULL,
  reason        TEXT NOT NULL,
  status        TEXT NOT NULL,
  party_ok      INTEGER NOT NULL DEFAULT 0,
  party_ref     TEXT,                       -- مرجع إقرار الطرف: واتساب/إيميل/محضر/رقم مستند — يتسجل مع الموافقة
  requested_by  TEXT,
  requested_at  TEXT NOT NULL,
  decided_by    TEXT,
  decided_at    TEXT,
  decision_note TEXT
)`);
try { D.db.exec('ALTER TABLE expense_bearer_transfers ADD COLUMN party_ref TEXT'); } catch (e) { /* العمود موجود */ }
D.db.exec('CREATE INDEX IF NOT EXISTS ix_ebt_expense ON expense_bearer_transfers(expense)');
D.db.exec('CREATE INDEX IF NOT EXISTS ix_ebt_status ON expense_bearer_transfers(status)');

const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const who = (u) => String((u && (u.username || u.name)) || 'system');

// ---- المسؤول الافتراضي لكل نوع مصروف ----
function defaultFor(category) {
  const cat = String(category == null ? '' : category).trim();
  try {
    const row = D.db.prepare('SELECT bearer FROM expense_bearer_defaults WHERE category=?').get(cat);
    if (row && BEARERS.includes(String(row.bearer))) return String(row.bearer);
  } catch (e) { /* الجدول لسه مااتعملش */ }
  return ROAD.includes(cat) ? DEF_ROAD : DEF_OTHER;
}

function defaults() {
  const seen = new Map();
  const add = (cat, src, at, by) => { const c = String(cat == null ? '' : cat).trim(); if (!c || seen.has(c)) return; seen.set(c, { category: c, bearer: defaultFor(c), source: src, updated_at: at || null, updated_by: by || null }); };
  try { D.db.prepare('SELECT category,bearer,updated_at,updated_by FROM expense_bearer_defaults ORDER BY category').all().forEach((r) => add(r.category, 'مخصص', r.updated_at, r.updated_by)); } catch (e) { }
  ROAD.forEach((c) => add(c, 'افتراضي'));
  try { D.db.prepare('SELECT DISTINCT category FROM expenses WHERE 1=1' + D.noTest('expenses') + " AND COALESCE(category,'')<>'' ORDER BY category").all().forEach((r) => add(r.category, 'افتراضي')); } catch (e) { }
  return Array.from(seen.values());
}

function setDefault(u, category, bearer) {
  const cat = String(category == null ? '' : category).trim();
  const b = String(bearer == null ? '' : bearer).trim();
  if (!cat) throw err('اكتب نوع المصروف');
  if (!BEARERS.includes(b)) throw err('يجب أن يكون المسؤول واحدًا من: ' + BEARERS.join(' · '));
  const prev = defaultFor(cat);
  D.db.prepare('INSERT INTO expense_bearer_defaults(category,bearer,updated_at,updated_by) VALUES(?,?,?,?) ON CONFLICT(category) DO UPDATE SET bearer=excluded.bearer, updated_at=excluded.updated_at, updated_by=excluded.updated_by')
    .run(cat, b, D.now(), who(u));
  try { D.audit(who(u), 'expense_bearer_default', 'expenses', cat, { from: prev, to: b }); } catch (e) { }
  return { category: cat, bearer: b, previous: prev };
}

// ---- مصروف واحد ----
function expenseOf(code) {
  const ex = D.db.prepare('SELECT * FROM expenses WHERE 1=1' + D.noTest('expenses') + ' AND code=?').get(String(code || '')) || null;
  if (!ex) throw nf('المصروف ' + code + ' غير موجود');
  return ex;
}

function transfersOf(expense) {
  return D.db.prepare('SELECT * FROM expense_bearer_transfers WHERE expense=? ORDER BY id').all(String(expense));
}

function openTransferOf(expense) {
  return D.db.prepare('SELECT * FROM expense_bearer_transfers WHERE expense=? AND status=? ORDER BY id DESC LIMIT 1').get(String(expense), OPEN) || null;
}

function view(expense) {
  const ex = expenseOf(expense);
  const rows = transfersOf(ex.code);
  const open = rows.filter((r) => r.status === OPEN);
  const accepted = rows.filter((r) => r.status === ACCEPTED);
  const bearer = String(ex.bearer || '') || defaultFor(ex.category);
  return {
    expense: ex.code, operation: ex.operation || null, date: ex.date || null, category: ex.category || null,
    amount: r2(ex.amount), status: ex.status || null,
    bearer, default_bearer: defaultFor(ex.category), moved: accepted.length > 0,
    transfers: rows.map((r) => ({
      id: r.id, from: r.from_bearer, to: r.to_bearer, status: r.status, reason: r.reason,
      requested_by: r.requested_by, requested_at: r.requested_at,
      decided_by: r.decided_by, decided_at: r.decided_at, decision_note: r.decision_note || '', party_ok: !!r.party_ok, party_ref: r.party_ref || '',
    })),
    pending: open.length,
  };
}

// ---- طلب تحويل المسؤولية ----
function request(u, expense, to, reason, operation) {
  const ex = expenseOf(expense);
  const st = String(ex.status || '');
  if (DEAD.includes(st)) throw err('المصروف ' + ex.code + ' حالته «' + st + '» — مايتحولش');
  const target = String(to == null ? '' : to).trim();
  if (!BEARERS.includes(target)) throw err('يجب أن يكون التحويل لواحد من: ' + BEARERS.join(' · '));
  const from = String(ex.bearer || '') || defaultFor(ex.category);
  if (target === from) throw err('المصروف متحمل بالفعل «' + from + '» — مفيش تحويل لنفس الطرف');
  if (openTransferOf(ex.code)) throw err('يوجد طلب تحويل مفتوح على المصروف ' + ex.code + ' — استنى الموافقة أو الرفض');
  const why = String(reason == null ? '' : reason).trim();
  if (why.length < 10) throw err('سبب التحويل لازم يتكتب بالحرف (١٠ أحرف على الأقل)');
  const op = String(operation || ex.operation || '').trim() || null;
  const id = D.tx(() => {
    const r = D.db.prepare('INSERT INTO expense_bearer_transfers(expense,operation,from_bearer,to_bearer,reason,status,requested_by,requested_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(ex.code, op, from, target, why.slice(0, 500), OPEN, who(u), D.now());
    return Number(r.lastInsertRowid);
  });
  try { D.audit(who(u), 'expense_bearer_request', 'expenses', ex.code, { from, to: target, transfer: id }); } catch (e) { }
  return view(ex.code);
}

// ---- قرار الموافقة (دور مالي، ومش اللي طلب) ----
function decide(u, id, action, note, partyOk, partyRef) {
  const row = D.db.prepare('SELECT * FROM expense_bearer_transfers WHERE id=?').get(+id);
  if (!row) throw nf('طلب التحويل ' + id + ' غير موجود');
  if (row.status !== OPEN) throw err('طلب التحويل ده حالته «' + row.status + '» — مفيش قرار تاني');
  const role = String((u && u.role) || '');
  if (!APPROVE_ROLES.includes(role)) throw forbid('اعتماد تحويل المسؤولية لدور مالي معتمد (' + APPROVE_ROLES.join(' · ') + ')');
  if (String(row.requested_by || '') && String(row.requested_by) === who(u)) throw forbid('اللي طلب التحويل مايعتمدوش بنفسه — محتاج شخص تاني');
  const act = String(action || '').trim();
  if (act !== 'approve' && act !== 'reject') throw err('القرار يجب أن يكون approve أو reject');
  const noteTxt = String(note == null ? '' : note).trim().slice(0, 500);
  if (act === 'reject' && !noteTxt) throw err('الرفض يحتاج سببًا مكتوبًا');
  const toOther = String(row.to_bearer) !== DEF_OTHER;
  if (act === 'approve' && toOther && !partyOk) throw err('تحويل المسؤولية على «' + row.to_bearer + '» محتاج إقرار الطرف ده موثّق — سجّل الموافقة الأول (واتساب/إيميل/محضر مع مرجعه)');
  const ex = expenseOf(row.expense);
  D.tx(() => {
    const ref = String(partyRef == null ? '' : partyRef).trim().slice(0, 300);
    D.db.prepare('UPDATE expense_bearer_transfers SET status=?, decided_by=?, decided_at=?, decision_note=?, party_ok=?, party_ref=? WHERE id=?')
      .run(act === 'approve' ? ACCEPTED : REJECTED, who(u), D.now(), noteTxt || null, act === 'approve' && partyOk ? 1 : 0, act === 'approve' && partyOk ? (ref || null) : null, +id);
    if (act === 'approve') D.db.prepare('UPDATE expenses SET bearer=? WHERE 1=1' + D.noTest('expenses') + ' AND code=?').run(String(row.to_bearer), ex.code);
  });
  // 2026-12-22: expenses جدول داخل في computeAll، والكتابة فوق خام — من غير bump «مين يتحمل» بيفضل قديم في الكاش بعد الموافقة
  if (act === 'approve') { try { D.bump(); } catch (e) { } }
  try { D.audit(who(u), act === 'approve' ? 'expense_bearer_approve' : 'expense_bearer_reject', 'expenses', ex.code, { transfer: +id, from: row.from_bearer, to: row.to_bearer, note: noteTxt.slice(0, 200) }); } catch (e) { }
  return Object.assign(view(ex.code), { decision: act });
}

// اسم العميل محسوب في compute (النقلة مابتحملش اسم العميل بنفسها) — قراءة بس، ولو فشلت مايتوقفش الملخص
function clientName(op) {
  try { const o = require('./compute').computeAll().maps.ops.get(String(op || '').toUpperCase()); return (o && o.client_name) || null; } catch (e) { return null; }
}

// ---- ملخص «مين يتحمل» على مستوى النقلة ----
function burden(operation) {
  const op = String(operation || '').trim().toUpperCase();
  const o = (() => { try { return D.db.prepare('SELECT code,status,truck,offer FROM operations WHERE 1=1' + D.noTest('operations') + ' AND code=?').get(op); } catch (e) { return null; } })();
  if (!o) throw nf('النقلة ' + op + ' غير موجودة');
  const exps = D.db.prepare('SELECT * FROM expenses WHERE 1=1' + D.noTest('expenses') + ' AND operation=? ORDER BY date, id').all(op);
  const totals = {};
  for (const b of BEARERS) totals[b] = { total: 0, approved: 0, pending: 0, count: 0 };
  const rows = [];
  let openTransfers = 0;
  for (const ex of exps) {
    const base = String(ex.bearer || '') || defaultFor(ex.category);
    const trs = transfersOf(ex.code);
    const acc = trs.filter((t) => t.status === ACCEPTED).pop() || null;
    const open = trs.filter((t) => t.status === OPEN);
    openTransfers += open.length;
    const amt = r2(ex.amount);
    const t = totals[base] || (totals[base] = { total: 0, approved: 0, pending: 0, count: 0 });
    t.total = r2(t.total + amt); t.count += 1;
    if (String(ex.status || '') === 'معتمد') t.approved = r2(t.approved + amt);
    if (String(ex.status || '') === R.OPEN_STATUS) t.pending = r2(t.pending + amt);
    rows.push({
      expense: ex.code, date: ex.date || null, category: ex.category || null, amount: amt, status: ex.status || null,
      bearer: base, default_bearer: defaultFor(ex.category), moved: !!acc,
      moved_by: acc ? acc.decided_by || acc.requested_by : null, moved_at: acc ? acc.decided_at || acc.requested_at : null,
      pending: open.length, pending_to: open.length ? open[0].to_bearer : null,
    });
  }
  return {
    operation: op, status: o.status || null, truck: o.truck || null, client_name: clientName(op),
    bearers: BEARERS, totals, rows, open_transfers: openTransfers,
    rule: 'المصروف بيتحسب على حساب «مين يتحمل» المسجل عليه. الافتراضي لكل نوع من الإعدادات، وأي تحويل لازم موافقة دور مالي + إقرار الطرف لو التحويل على العميل أو المورد.',
  };
}

// ---- المسارات ----
async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || !p[0]) return false;
  if (p[0] === 'expense-bearer-defaults') {
    if (!u) throw forbid('يتطلب تسجيل الدخول');
    if (!STAFF.includes(u.role)) throw forbid('إعدادات «مين يتحمل المصروف» للحسابات والتشغيل');
    if (method === 'GET') { send(ctx.res, 200, { bearers: BEARERS, defaults: defaults() }); return true; }
    if (method === 'POST') {
      if (!APPROVE_ROLES.includes(u.role)) throw forbid('تعديل المسؤول الافتراضي لدور مالي معتمد');
      const b = await readBody(ctx.req);
      send(ctx.res, 200, setDefault(u, b && b.category, b && b.bearer)); return true;
    }
    return false;
  }
  if (p[0] === 'expenses' && p[1] && p[2] === 'bearer' && method === 'GET') {
    if (!u) throw forbid('يتطلب تسجيل الدخول');
    if (!STAFF.includes(u.role)) throw forbid('تفاصيل «مين يتحمل» للحسابات والتشغيل');
    send(ctx.res, 200, view(decodeURIComponent(p[1]))); return true;
  }
  if (p[0] === 'expenses' && p[1] && p[2] === 'transfer' && method === 'POST') {
    if (!u) throw forbid('يتطلب تسجيل الدخول');
    if (!STAFF.includes(u.role)) throw forbid('طلب تحويل المسؤولية للحسابات والتشغيل');
    const b = await readBody(ctx.req);
    send(ctx.res, 200, request(u, decodeURIComponent(p[1]), b && b.to, b && b.reason, b && b.operation)); return true;
  }
  if (p[0] === 'expense-transfers') {
    if (!u) throw forbid('يتطلب تسجيل الدخول');
    if (!STAFF.includes(u.role)) throw forbid('تحويلات المسؤولية للحسابات والتشغيل');
    if (method === 'GET') {
      const q = (ctx.url && ctx.url.searchParams) || null;
      const st = q && q.get('status') ? String(q.get('status')) : '';
      const op = q && q.get('operation') ? String(q.get('operation')).toUpperCase() : '';
      let rows = D.db.prepare('SELECT * FROM expense_bearer_transfers ORDER BY id DESC LIMIT 200').all();
      if (st) rows = rows.filter((r) => String(r.status) === st);
      if (op) rows = rows.filter((r) => String(r.operation || '').toUpperCase() === op);
      send(ctx.res, 200, { rows }); return true;
    }
    if (method === 'POST' && p[1] && (p[2] === 'approve' || p[2] === 'reject')) {
      const b = await readBody(ctx.req);
      send(ctx.res, 200, decide(u, decodeURIComponent(p[1]), p[2], b && b.note, !!(b && b.party_ok), b && b.party_ref)); return true;
    }
    return false;
  }
  if (p[0] === 'operations' && p[1] && p[2] === 'burden' && method === 'GET') {
    if (!u) throw forbid('يتطلب تسجيل الدخول');
    if (!STAFF.includes(u.role)) throw forbid('ملخص «مين يتحمل» للحسابات والتشغيل');
    send(ctx.res, 200, burden(decodeURIComponent(p[1]))); return true;
  }
  return false;
}

module.exports = { BEARERS, defaultFor, defaults, setDefault, view, request, decide, burden, transfersOf, route, APPROVE_ROLES };
