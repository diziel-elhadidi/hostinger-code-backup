'use strict';
// paydemand.js — UJ-PAY-02 (2026-12-22): كيان «مطالبة دفع» بيتفتح من حساب العميل ويتقفل بالتحصيل.
// قبل كده كان فيه فواتير بمدفوع/متبقي + تذكيرات + قايمة تحصيل، بس مفيش مستند «بنطالب العميل بكذا».
// القواعد:
//  - المطالبة بتتفتح بمبلغ = المتأخر/المستحق على العميل (أو مبلغ مكتوب)، وبتتقفل لما التحصيل يغطيها.
//  - الإقفال بيتحقق من التحصيل الفعلي (مدفوعات الفواتير بعد وقت الفتح) — مش زرار بيقفل وخلاص.
//  - المطالبة مستند مطالبة، مش قيد محاسبي: مفيش أي كتابة في الـledger ولا في الفواتير.
const D = require('./db');
let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS payment_demands(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    party TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT,
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'مفتوحة',
    opened_at TEXT,
    opened_by TEXT,
    closed_at TEXT,
    closed_by TEXT,
    close_ref TEXT,
    note TEXT
  );
  CREATE INDEX IF NOT EXISTS payment_demands_party ON payment_demands(party, status);`);
  _ok = true;
}
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
const today = () => String(D.now() || '').slice(0, 10);

function nextCode() {
  const r = D.db.prepare("SELECT code FROM payment_demands WHERE code LIKE 'PD-%' ORDER BY id DESC LIMIT 1").get();
  const n = r ? (parseInt(String(r.code).slice(3), 10) || 0) : 0;
  return 'PD-' + String(n + 1).padStart(4, '0');
}
function partyName(code) { try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(String(code || '')); return (p && p.name) || String(code || ''); } catch (e) { return String(code || ''); } }

// المستحق على العميل من الفواتير الصادرة (الإجمالي − المدفوع غير الملغي)
function outstanding(party, currency) {
  try {
    const rows = D.db.prepare("SELECT invoice_no, currency, total FROM invoices WHERE party_code=? AND COALESCE(status,'') NOT IN ('ملغاة','مسودة')").all(String(party || ''));
    let out = 0;
    for (const r of rows) {
      if (currency && String(r.currency || '') && String(r.currency) !== String(currency)) continue;
      let paid = 0;
      try { paid = N(D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no=? AND voided_at IS NULL').get(r.invoice_no).s); } catch (e) { paid = 0; }
      out = r2(out + Math.max(0, r2(N(r.total) - paid)));
    }
    return out;
  } catch (e) { return 0; }
}

function open(input, u) {
  ensure();
  const b = input || {};
  const party = String(b.party || '').trim();
  if (!party) throw Object.assign(new Error('حدد العميل'), { status: 400 });
  const cur = b.currency ? String(b.currency).slice(0, 12) : null;
  const amount = b.amount == null || b.amount === '' ? outstanding(party, cur) : r2(b.amount);
  if (!(amount > 0)) throw Object.assign(new Error('مفيش مبلغ مستحق على العميل ده — اكتب المبلغ لو المطالبة بمبلغ معين'), { status: 400 });
  // السقف: المطالبة مبيعديش المبلغ المستحق فعليًا على العميل
  const owed = outstanding(party, cur);
  if (r2(amount) > r2(owed + 0.009)) throw Object.assign(new Error('المطالبة ' + r2(amount) + ' أكبر من المستحق على العميل ' + r2(owed) + ' — عدّل المبلغ'), { status: 400 });
  const code = nextCode();
  const at = D.now();
  D.tx(() => {
    D.db.prepare('INSERT INTO payment_demands(code,party,amount,currency,due_date,status,opened_at,opened_by,note) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(code, party, amount, cur || 'جنيه', b.due_date ? String(b.due_date).slice(0, 10) : null, 'مفتوحة', at, WHO(u), b.note ? String(b.note).slice(0, 300) : null);
    D.audit(WHO(u), 'payment_demand_open', 'payment_demands', code, { party, amount });
  });
  return view(code);
}

function row(code) { ensure(); return D.db.prepare('SELECT * FROM payment_demands WHERE code=?').get(String(code || '')); }
function view(code) {
  const r = row(code);
  if (!r) return null;
  const paid = collected(r);
  return { code: r.code, party: r.party, party_name: partyName(r.party), amount: r2(r.amount), currency: r.currency || 'جنيه',
    due_date: r.due_date || null, status: r.status, opened_at: r.opened_at, opened_by: r.opened_by,
    closed_at: r.closed_at || null, closed_by: r.closed_by || null, close_ref: r.close_ref || null,
    note: r.note || null, collected: paid, left: r2(Math.max(0, r2(r.amount) - paid)) };
}
// المحصّل على العميل بعد وقت فتح المطالبة (كل المدفوعات مش بس بتاعة مطالبة معينة)
function collected(r) {
  try {
    const rows = D.db.prepare('SELECT invoice_no FROM invoices WHERE party_code=?').all(String(r.party || ''));
    let sum = 0;
    for (const x of rows) {
      try { sum = r2(sum + N(D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no=? AND voided_at IS NULL AND at>=?').get(x.invoice_no, String(r.opened_at || '')).s)); } catch (e) {}
    }
    return sum;
  } catch (e) { return 0; }
}

// الإقفال: لازم التحصيل يغطي المبلغ. المبلغ الجزئي مرفوض برسالة فيها المتبقي.
function close(code, input, u) {
  ensure();
  const b = input || {};
  const r = row(code);
  if (!r) throw Object.assign(new Error('المطالبة غير موجودة'), { status: 404 });
  if (r.status !== 'مفتوحة') throw Object.assign(new Error('المطالبة مقفولة بالفعل'), { status: 400 });
  const v = view(code);
  if (v.left > 0.009) throw Object.assign(new Error('التحصيل لسه ما غطّاش المطالبة — المتبقي ' + v.left + ' ' + v.currency), { status: 400 });
  const at = String(b.at || D.now());
  D.tx(() => {
    D.db.prepare("UPDATE payment_demands SET status='مقفولة', closed_at=?, closed_by=?, close_ref=? WHERE code=?")
      .run(at, WHO(u), b.ref ? String(b.ref).slice(0, 80) : null, String(code));
    D.audit(WHO(u), 'payment_demand_close', 'payment_demands', String(code), { amount: v.amount, collected: v.collected, ref: b.ref || null });
  });
  return view(code);
}

// إقفال تلقائي: أي مطالبة اتغطّت بالتحصيل
function sync(u) {
  ensure();
  const rows = D.db.prepare("SELECT code FROM payment_demands WHERE status='مفتوحة'").all();
  const closed = [];
  for (const x of rows) {
    const v = view(x.code);
    if (v && v.left <= 0.009) { try { close(x.code, { ref: 'تحصيل تلقائي' }, u || { username: 'system' }); closed.push(x.code); } catch (e) {} }
  }
  return closed;
}

function list(q) {
  ensure();
  const o = q || {};
  let rows = D.db.prepare('SELECT code FROM payment_demands ORDER BY id DESC LIMIT 500').all().map((x) => view(x.code));
  if (o.party) rows = rows.filter((x) => String(x.party) === String(o.party));
  if (o.status) rows = rows.filter((x) => String(x.status) === String(o.status));
  if (o.from) rows = rows.filter((x) => String(x.opened_at || '').slice(0, 10) >= String(o.from).slice(0, 10));
  if (o.to) rows = rows.filter((x) => String(x.opened_at || '').slice(0, 10) <= String(o.to).slice(0, 10));
  return rows;
}

const READERS = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'sales'];
const WRITERS = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (p[0] !== 'payment-demands') return false;
  if (!u) throw forbid('سجّل الدخول');
  const role = String(u.role || '');
  if (!READERS.includes(role)) throw forbid('مطالبات الدفع للمالية والإدارة والمبيعات');
  const q = url.searchParams;
  if (method === 'GET' && !p[1]) { send(res, 200, { ok: true, demands: list({ party: q.get('party'), status: q.get('status'), from: q.get('from'), to: q.get('to') }) }); return true; }
  if (method === 'GET' && p[1]) { const v = view(decodeURIComponent(p[1])); if (!v) throw nf('المطالبة غير موجودة'); send(res, 200, v); return true; }
  if (method === 'POST' && !p[1]) {
    if (!WRITERS.includes(role)) throw forbid('فتح مطالبة دفع للمالية والإدارة');
    send(res, 200, open(await readBody(req), u));
    return true;
  }
  if (method === 'POST' && p[1] === 'sync') { const c = sync(u); send(res, 200, { ok: true, closed: c }); return true; }
  if (method === 'POST' && p[1] && p[2] === 'close') { send(res, 200, close(decodeURIComponent(p[1]), await readBody(req), u)); return true; }
  throw nf();
}

module.exports = { ensure, open, close, sync, list, view, outstanding, route, READERS, WRITERS };
