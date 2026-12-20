'use strict';
// ============================================================================
// خطة سداد النقلة — قرار محمد ١٧ ديسمبر ٢٠٢٦ (رسالة 155914846 + 155917316)
//   ١٠٪ عربون حجز قبل تحرك العربية — النقلة ماتتحركش من غيره.
//   ٥٠٪ عند وصول العربية.
//   ٤٠٪ قبل التفريغ، بعد استلام الكمية ومطابقتها (العجز بيتخصم ويتسوى قبل التفريغ).
// كل دفعة بحالة (مستحقة · مدفوعة · متأخرة) وتاريخ استحقاق.
// الإلغاء: قبل ٢٤ ساعة من التحميل → العربون يترد كامل · أقل من ٢٤ ساعة → رصيد
// للنقلة الجاية (مش كاش) · إلغاء ديزل → رد كاش في كل الحالات.
// ============================================================================
const D = require('./db');

const PCT = { deposit: 10, on_arrival: 50, before_unload: 40 };
const LABELS = { deposit: 'عربون حجز (١٠٪)', on_arrival: 'عند وصول الشاحنة (٥٠٪)', before_unload: 'قبل التفريغ (٤٠٪)' };
const ST = { due: 'مستحقة', paid: 'مدفوعة', late: 'متأخرة', refunded: 'مردود', credit: 'رصيد' };
const ACTIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_trip_payplan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_code TEXT NOT NULL, seq INTEGER NOT NULL, key TEXT NOT NULL, label TEXT NOT NULL,
    pct REAL NOT NULL, amount REAL NOT NULL DEFAULT 0, due_at TEXT, status TEXT NOT NULL DEFAULT 'مستحقة',
    paid_at TEXT, paid_amount REAL, method TEXT, note TEXT, created_at TEXT, updated_at TEXT)`);
  D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS dz_trip_payplan_uq ON dz_trip_payplan(op_code, seq)");
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_party_credit (
    id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, op_code TEXT, amount REAL NOT NULL,
    reason TEXT, used_op TEXT, created_at TEXT)`);
  // شرط السداد القياسي ١٠/٥٠/٤٠ — صف واحد نشط لو مفيش
  try {
    const n = D.db.prepare("SELECT COUNT(*) n FROM contract_pay_terms WHERE COALESCE(active,0)=1").get().n;
    if (!n) D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,deposit_pct,after_load_pct,before_unload_pct,active,notes,created_at,updated_at) VALUES(NULL,'STD-10-50-40','القياسي ١٠/٥٠/٤٠',?,?,?,1,?,?,?)")
      .run(PCT.deposit, PCT.on_arrival, PCT.before_unload, 'قرار محمد 2026-12-17', D.now(), D.now());
  } catch (e) {}
  _ready = true;
}
const now = () => D.now();
const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;

function tripTotal(op) {
  if (!op) return 0;
  for (const k of ['agreed_price', 'calc', 'client_price', 'price', 'total', 'amount']) if (N(op[k])) return r2(N(op[k]));
  return 0;
}
function planFor(opCode) {
  ensure();
  const code = String(opCode || '');
  const rows = D.db.prepare('SELECT * FROM dz_trip_payplan WHERE op_code=? ORDER BY seq').all(code);
  if (rows.length) return rows;
  const op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(code);
  if (!op) return [];
  const total = tripTotal(op);
  const ins = D.db.prepare('INSERT INTO dz_trip_payplan(op_code,seq,key,label,pct,amount,due_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  const start = String(op.start_date || op.load_date || '').slice(0, 10);
  const dueAt = (k) => (start ? start + 'T00:00:00' : null);
  const seqs = [['deposit', 1], ['on_arrival', 2], ['before_unload', 3]];
  D.tx(() => { for (const [k, s] of seqs) ins.run(code, s, k, LABELS[k], PCT[k], r2(total * PCT[k] / 100), dueAt(k), ST.due, now(), now()); });
  return D.db.prepare('SELECT * FROM dz_trip_payplan WHERE op_code=? ORDER BY seq').all(code);
}
function mark(id, status, opts) {
  ensure(); opts = opts || {};
  const r = D.db.prepare('SELECT * FROM dz_trip_payplan WHERE id=?').get(Number(id) || 0);
  if (!r) throw Object.assign(new Error('الدفعة غير موجودة'), { status: 404 });
  D.db.prepare('UPDATE dz_trip_payplan SET status=?, paid_at=?, paid_amount=?, method=?, note=?, updated_at=? WHERE id=?')
    .run(status, opts.paid_at || (status === ST.paid ? now() : r.paid_at), opts.paid_amount != null ? N(opts.paid_amount) : r.paid_amount, opts.method || r.method, opts.note || r.note, now(), r.id);
  try { require('./actionlog').log({ action: 'payplan_' + status, entity: 'dz_trip_payplan', entity_id: String(r.id), detail: r.op_code + ' ' + r.label, before: { status: r.status }, after: { status } }); } catch (e) {}
  return D.db.prepare('SELECT * FROM dz_trip_payplan WHERE id=?').get(r.id);
}
function depositPaid(opCode) {
  ensure();
  const rows = planFor(opCode);
  const d = rows.find((x) => x.key === 'deposit');
  return !!d && d.status === ST.paid;
}
// البوابة: النقلة ماتتحركش من غير العربون
function canStart(opCode) {
  ensure();
  const rows = planFor(opCode);
  if (!rows.length) return { ok: true, why: 'مفيش خطة — مش بنمنع' };
  if (depositPaid(opCode)) return { ok: true };
  return { ok: false, why: 'العربون ١٠٪ لسه مش مدفوع — النقلة ماتتحركش قبل تحصيله.', deposit: rows.find((x) => x.key === 'deposit') };
}
// الإلغاء: بيرجّع الحالة والقرار والسبب
function cancel(opCode, opts) {
  ensure(); opts = opts || {};
  const rows = planFor(opCode);
  const dep = rows.find((x) => x.key === 'deposit');
  if (!dep) return { ok: false, why: 'مفيش عربون مسجل' };
  if (dep.status !== ST.paid) return { ok: false, why: 'العربون مش مدفوع — مفيش حاجة تترد' };
  const by = String(opts.by || 'client');            // client | diziel
  const hoursToLoad = Number(opts.hours_to_load);
  let state, why;
  if (by === 'diziel') { state = ST.refunded; why = 'إلغاء من ديزل (' + (opts.reason || 'عطل/مفيش عربية/تأخير من عندنا') + ') — رد كاش'; }
  else if (!isFinite(hoursToLoad) || hoursToLoad >= 24) { state = ST.refunded; why = 'إلغاء العميل قبل ٢٤ ساعة من التحميل — رد كاش كامل'; }
  else { state = ST.credit; why = 'إلغاء العميل أقل من ٢٤ ساعة — رصيد للنقلة الجاية، مش كاش'; }
  mark(dep.id, state, { note: why });
  if (state === ST.credit) {
    const op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode));
    let party = op ? String(op.supplier_snap || '') : '';
    try { const of = op && op.offer ? D.db.prepare('SELECT client FROM offers WHERE code=?').get(op.offer) : null; if (of && of.client) party = String(of.client); } catch (e) {}
    D.db.prepare('INSERT INTO dz_party_credit(party,op_code,amount,reason,created_at) VALUES(?,?,?,?,?)').run(party, String(opCode), N(dep.paid_amount || dep.amount), why, now());
  }
  try { require('./actionlog').log({ action: 'payplan_cancel', entity: 'dz_trip_payplan', entity_id: String(dep.id), detail: why, before: { status: dep.status }, after: { status: state } }); } catch (e) {}
  return { ok: true, state, why, deposit: dep.id };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid }) {
  if (p[0] !== 'payplan') return false;
  ensure();
  if (!u) throw Object.assign(new Error('سجّل الدخول الأول.'), { status: 401 });
  const READ = ['admin', 'executive', 'accountant', 'fin_mgr', 'operations', 'ops_mgr', 'sales_mgr'];
  const WRITE = ['admin', 'accountant', 'fin_mgr'];
  const role = String(u.role || '');
  if (method === 'GET' && p[1]) { if (!READ.includes(role)) throw forbid('ليس من صلاحيتك.'); return send(res, 200, { ok: true, plan: planFor(p[1]), can_start: canStart(p[1]) }), true; }
  if (method === 'POST' && p[1] === 'build') { const b = await readBody(req, 4096); if (!WRITE.includes(role) && !READ.includes(role)) throw forbid('ليس من صلاحيتك.'); return send(res, 200, { ok: true, plan: planFor(String(b.op_code || '')) }), true; }
  if (method === 'POST' && p[1] === 'mark') { const b = await readBody(req, 4096); if (!WRITE.includes(role)) throw forbid('تحصيل الدفعات للمحاسبة والمالية بس.'); return send(res, 200, { ok: true, line: mark(b.id, String(b.status || ST.paid), b) }), true; }
  if (method === 'POST' && p[1] === 'cancel') { const b = await readBody(req, 4096); if (!WRITE.includes(role)) throw forbid('قرار الإلغاء للمحاسبة والمالية بس.'); return send(res, 200, Object.assign({ ok: true }, cancel(String(b.op_code || ''), b))), true; }
  throw bad('مسار غير معروف.');
}

module.exports = { route, ensure, planFor, mark, canStart, depositPaid, cancel, tripTotal, PCT, ST };
