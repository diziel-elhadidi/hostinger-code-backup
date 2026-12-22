'use strict';
// installments.js — UJ-INSTALL (2026-12-22): تقسيط العملاء + عقد الالتزام بسداد الأقساط للشركة الوسيطة.
// القواعد:
//  - خطة أقساط = صف في installment_plans + صف لكل قسط في installments (مبلغ وتاريخ استحقاق وحالة).
//  - سداد قسط بيكتب حدث فلوس في money_events بالنوع installment_pay (جوه نفس الـtx).
//  - القسط المتأخر بيتحدد من التاريخ (refreshOverdue) وبيظهر في المديونيات وبيأثر على حد العميل الائتماني
//    عبر exposureOf() اللي credit-gate بيضمها للالتزام المفتوح.
//  - عقد الالتزام مستند بيتولد من بيانات الخطة، وبيتسجل إنه اتولد وامتى وبمين.
// المبالغ هنا بتتسجل بس — مفيش أي قيد في الـledger ولا في الفواتير من الموديول ده.
const D = require('./db');
let MEV = null; try { MEV = require('./moneyevents'); } catch (e) { MEV = null; }

let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS installment_plans(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    party TEXT NOT NULL,
    op_code TEXT,
    total REAL NOT NULL,
    count INTEGER NOT NULL,
    currency TEXT,
    start_date TEXT,
    status TEXT NOT NULL DEFAULT 'نشط',
    provider TEXT,
    fee_pct REAL,
    contract_at TEXT,
    contract_by TEXT,
    contract_ref TEXT,
    note TEXT,
    created_by TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS installments(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan TEXT NOT NULL,
    seq INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'مستحق',
    paid_at TEXT,
    paid_amount REAL,
    paid_by TEXT,
    pay_ref TEXT
  );
  CREATE INDEX IF NOT EXISTS installments_plan ON installments(plan, seq);
  CREATE INDEX IF NOT EXISTS installments_due ON installments(status, due_date);
  CREATE INDEX IF NOT EXISTS installment_plans_party ON installment_plans(party, status);`);
  _ok = true;
}

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const today = () => String(D.now() || '').slice(0, 10);
const WHO = (u) => String((u && (u.username || u.name)) || 'system');

function nextCode() {
  const r = D.db.prepare("SELECT code FROM installment_plans WHERE code LIKE 'INS-%' ORDER BY id DESC LIMIT 1").get();
  const n = r ? (parseInt(String(r.code).slice(4), 10) || 0) : 0;
  return 'INS-' + String(n + 1).padStart(4, '0');
}
function partyName(code) {
  try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(String(code || '')); return (p && p.name) || String(code || ''); } catch (e) { return String(code || ''); }
}
function addMonths(iso, months) {
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
  if (isNaN(d.getTime())) return String(iso).slice(0, 10);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < day) d.setUTCDate(0);   // ٣١ يناير → آخر الشهر اللي بعده
  return d.toISOString().slice(0, 10);
}

// إنشاء خطة: المبلغ بيتقسم بالتساوي والباقي (كسور الجنيه) على القسط الأخير
function createPlan(input, u) {
  ensure();
  const b = input || {};
  const party = String(b.party || '').trim();
  if (!party) throw Object.assign(new Error('حدد العميل'), { status: 400 });
  const total = r2(b.total);
  if (!(total > 0)) throw Object.assign(new Error('اكتب إجمالي الأقساط (أكبر من صفر)'), { status: 400 });
  const count = Math.trunc(N(b.count));
  if (!(count >= 1 && count <= 60)) throw Object.assign(new Error('عدد الأقساط من ١ لـ ٦٠'), { status: 400 });
  const start = String(b.start_date || today()).slice(0, 10);
  const cur = String(b.currency || 'جنيه').slice(0, 12);
  const code = nextCode();
  const at = D.now();
  const per = r2(total / count);
  const rows = [];
  let sum = 0;
  for (let i = 1; i <= count; i++) {
    const amount = i === count ? r2(total - sum) : per;
    sum = r2(sum + amount);
    rows.push({ seq: i, due_date: addMonths(start, i - 1), amount });
  }
  D.tx(() => {
    D.db.prepare('INSERT INTO installment_plans(code,party,op_code,total,count,currency,start_date,status,provider,fee_pct,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, party, b.op_code ? String(b.op_code) : null, total, count, cur, start, 'نشط',
        b.provider ? String(b.provider).slice(0, 60) : null, b.fee_pct == null || b.fee_pct === '' ? null : N(b.fee_pct),
        b.note ? String(b.note).slice(0, 300) : null, WHO(u), at);
    const ins = D.db.prepare('INSERT INTO installments(plan,seq,due_date,amount,status) VALUES(?,?,?,?,?)');
    for (const r of rows) ins.run(code, r.seq, r.due_date, r.amount, 'مستحق');
    D.audit(WHO(u), 'installment_plan', 'installment_plans', code, { party, total, count, provider: b.provider || null });
  });
  return view(code);
}

function planRow(code) { ensure(); return D.db.prepare('SELECT * FROM installment_plans WHERE code=?').get(String(code || '')); }
function rowsOf(code) { return D.db.prepare('SELECT * FROM installments WHERE plan=? ORDER BY seq').all(String(code || '')); }

function view(code) {
  const p = planRow(code);
  if (!p) return null;
  const rows = rowsOf(code).map((r) => ({
    seq: r.seq, due_date: r.due_date, amount: r2(r.amount), status: r.status,
    paid_amount: r2(r.paid_amount), paid_at: r.paid_at || null, pay_ref: r.pay_ref || null,
    left: r2(r2(r.amount) - r2(r.paid_amount)),
  }));
  const paid = r2(rows.reduce((a, r) => a + r.paid_amount, 0));
  const left = r2(rows.reduce((a, r) => a + r.left, 0));
  const od = rows.filter((r) => r.status === 'متأخر');
  return {
    code: p.code, party: p.party, party_name: partyName(p.party), op_code: p.op_code || null,
    total: r2(p.total), count: p.count, currency: p.currency || 'جنيه', start_date: p.start_date,
    status: p.status, provider: p.provider || null, fee_pct: p.fee_pct == null ? null : N(p.fee_pct),
    contract_at: p.contract_at || null, contract_by: p.contract_by || null, contract_ref: p.contract_ref || null,
    paid, left, overdue_amount: r2(od.reduce((a, r) => a + r.left, 0)), overdue_count: od.length,
    installments: rows,
  };
}

// تعليم المتأخر: أي قسط «مستحق» وتاريخه قبل النهارده
function refreshOverdue(asOf) {
  ensure();
  const d = String(asOf || today()).slice(0, 10);
  const r = D.db.prepare("UPDATE installments SET status='متأخر' WHERE status='مستحق' AND due_date < ?").run(d);
  return Number((r && r.changes) || 0);
}

function overdueOf(party) {
  ensure();
  const rows = D.db.prepare("SELECT * FROM installments WHERE status='متأخر' AND plan IN (SELECT code FROM installment_plans WHERE party=?)").all(String(party || ''));
  return { amount: r2(rows.reduce((a, r) => a + (r2(r.amount) - r2(r.paid_amount)), 0)), count: rows.length, rows };
}

function overdueAll() {
  ensure();
  const rows = D.db.prepare(`SELECT i.*, p.party, p.currency FROM installments i JOIN installment_plans p ON p.code=i.plan
    WHERE i.status='متأخر' ORDER BY i.due_date ASC LIMIT 500`).all();
  return rows.map((r) => ({ plan: r.plan, party: r.party, party_name: partyName(r.party), seq: r.seq, due_date: r.due_date, amount: r2(r.amount), left: r2(r2(r.amount) - r2(r.paid_amount)), currency: r.currency || 'جنيه' }));
}

// الالتزام المفتوح على العميل = مجموع المتبقي في كل الأقساط (بيتضم لالتزام حد الائتمان)
function exposureOf(party) {
  try {
    ensure();
    const rows = D.db.prepare(`SELECT i.amount, i.paid_amount FROM installments i JOIN installment_plans p ON p.code=i.plan
      WHERE p.party=? AND p.status<>'ملغي'`).all(String(party || ''));
    return r2(rows.reduce((a, r) => a + (r2(r.amount) - r2(r.paid_amount)), 0));
  } catch (e) { return 0; }
}

// سداد قسط: بيسجل الحدث في money_events جوه نفس الـtx (المبلغ قد يكون جزئي)
function pay(code, seq, input, u) {
  ensure();
  const b = input || {};
  const p = planRow(code);
  if (!p) throw Object.assign(new Error('خطة الأقساط غير موجودة'), { status: 404 });
  if (p.status === 'ملغي') throw Object.assign(new Error('الخطة ملغاة'), { status: 400 });
  const row = D.db.prepare('SELECT * FROM installments WHERE plan=? AND seq=?').get(String(code), Math.trunc(N(seq)));
  if (!row) throw Object.assign(new Error('القسط غير موجود'), { status: 404 });
  const left = r2(r2(row.amount) - r2(row.paid_amount));
  if (left <= 0) throw Object.assign(new Error('القسط مسدد بالفعل'), { status: 400 });
  const amount = r2(b.amount == null || b.amount === '' ? left : b.amount);
  if (!(amount > 0)) throw Object.assign(new Error('اكتب مبلغ السداد'), { status: 400 });
  if (amount > left + 0.001) throw Object.assign(new Error('المبلغ أكبر من المتبقي على القسط (' + left + ')'), { status: 400 });
  const at = String(b.at || D.now());
  const paid = r2(r2(row.paid_amount) + amount);
  const full = paid >= r2(row.amount) - 0.001;
  D.tx(() => {
    D.db.prepare('UPDATE installments SET paid_amount=?, paid_at=?, paid_by=?, pay_ref=?, status=? WHERE plan=? AND seq=?')
      .run(paid, at, WHO(u), b.ref ? String(b.ref).slice(0, 80) : null, full ? 'مسدد' : row.status, String(code), row.seq);
    if (MEV) MEV.record({ op: p.op_code || p.code, kind: 'installment_pay', amount, actor: WHO(u), ref: String(code) + '/' + row.seq, note: 'سداد قسط ' + row.seq + ' من ' + p.count + (full ? ' (كامل)' : ' (جزئي)') });
    D.audit(WHO(u), 'installment_pay', 'installment_plans', String(code), { seq: row.seq, amount, left: r2(left - amount), full });
    const st = D.db.prepare("SELECT COUNT(*) c FROM installments WHERE plan=? AND status<>'مسدد'").get(String(code));
    if (!Number(st.c)) D.db.prepare("UPDATE installment_plans SET status='مكتمل' WHERE code=?").run(String(code));
  });
  return view(code);
}

// عقد الالتزام: بيتولد من بيانات الخطة وبيتسجل إنه اتولد وامتى وبمين
function contract(code, u) {
  ensure();
  const v = view(code);
  if (!v) throw Object.assign(new Error('خطة الأقساط غير موجودة'), { status: 404 });
  const ref = 'CTR-' + String(v.code).replace(/^INS-/, '');
  const lines = [];
  lines.push('عقد التزام بسداد أقساط — ديزيل');
  lines.push('الرقم: ' + ref + '   ·   تاريخ الإصدار: ' + String(D.now()).slice(0, 10));
  lines.push('العميل: ' + v.party_name + ' (' + v.party + ')');
  if (v.provider) lines.push('الشركة الوسيطة: ' + v.provider);
  lines.push('إجمالي المبلغ: ' + v.total.toLocaleString('en-US') + ' ' + v.currency + ' على ' + v.count + ' قسط' + (v.fee_pct != null ? ' — نسبة التقسيط ' + v.fee_pct + '% يتحملها العميل' : ''));
  lines.push('أول استحقاق: ' + v.start_date);
  lines.push('');
  lines.push('جدول الأقساط:');
  for (const r of v.installments) lines.push('  ' + r.seq + ') ' + r.due_date + ' — ' + r.amount.toLocaleString('en-US') + ' ' + v.currency);
  lines.push('');
  lines.push('يلتزم العميل بسداد كل قسط في تاريخ استحقاقه للشركة الوسيطة، والتأخر في السداد يترتب عليه ما تنص عليه شروط الشركة الوسيطة،');
  lines.push('وتحق لديزيل المطالبة بالمستحق ووقف الخدمة عن الحساب حتى السداد.');
  lines.push('تم توليد العقد من بيانات الخطة المسجلة في النظام.');
  const text = lines.join('\n');
  D.tx(() => {
    D.db.prepare('UPDATE installment_plans SET contract_at=?, contract_by=?, contract_ref=? WHERE code=?').run(D.now(), WHO(u), ref, String(code));
    D.audit(WHO(u), 'installment_contract', 'installment_plans', String(code), { ref, total: v.total, count: v.count });
  });
  return { ref, text, at: D.now(), by: WHO(u) };
}

const READERS = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'operations', 'ops_mgr', 'sales'];
const WRITERS = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'sales'];

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad, nf } = ctx;
  if (p[0] !== 'installments') return false;
  if (!u) throw forbid('سجّل الدخول');
  const role = String(u.role || '');
  if (!READERS.includes(role)) throw forbid('الأقساط للمالية والإدارة والمبيعات والتشغيل');
  if (method === 'GET' && !p[1]) {
    refreshOverdue();
    const party = String(url.searchParams.get('party') || '').trim();
    if (party) {
      const plans = D.db.prepare('SELECT code FROM installment_plans WHERE party=? ORDER BY id DESC').all(party).map((r) => view(r.code));
      const od = overdueOf(party);
      send(res, 200, { ok: true, party, plans, overdue: od.amount, overdue_count: od.count, exposure: exposureOf(party) });
      return true;
    }
    send(res, 200, { ok: true, overdue: overdueAll() });
    return true;
  }
  if (method === 'GET' && p[1]) { const v = view(decodeURIComponent(p[1])); if (!v) throw nf('خطة الأقساط غير موجودة'); send(res, 200, v); return true; }
  if (method === 'POST' && !p[1]) {
    if (!WRITERS.includes(role)) throw forbid('إنشاء خطة أقساط للمالية والإدارة والمبيعات');
    const b = await readBody(req);
    send(res, 200, createPlan(b, u));
    return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'pay') {
    if (!WRITERS.includes(role)) throw forbid('تسجيل سداد القسط للمالية والإدارة والمبيعات');
    const b = await readBody(req);
    send(res, 200, pay(decodeURIComponent(p[1]), b.seq, b, u));
    return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'contract') {
    if (!WRITERS.includes(role)) throw forbid('توليد عقد الالتزام للمالية والإدارة والمبيعات');
    send(res, 200, contract(decodeURIComponent(p[1]), u));
    return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'refresh') { send(res, 200, { ok: true, marked: refreshOverdue() }); return true; }
  throw nf();
}

module.exports = { ensure, createPlan, view, pay, contract, refreshOverdue, overdueOf, overdueAll, exposureOf, route, READERS, WRITERS };
