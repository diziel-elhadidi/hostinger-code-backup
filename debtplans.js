'use strict';
// debtplans.js — UJ-INSTALL (2026-12-22): خطط التزام بسداد أقساط + عقد التزام + فواتير وإشعارات الأقساط.
//   مستقل تمامًا عن installments.js (موديول تقسيط العملاء/الجهة الممولة) — ملف وجداول ومسار مختلفين:
//     debt_plans · debt_installments · debt_invoices   ·   /api/debt-plans
//
// درس اتدفع تمنه غالي (٢٢ ديسمبر ٢٠٢٦): الملف ده اتكتب الأول باسم installments.js فوق موديول تقسيط العملاء
// الأصلي اللي كان موجود على release — يعني استبدال موديول شغال من غير ما حد ياخد باله. القاعدة من دلوقتي:
//   قبل أي كتابة على ملف في الريبو: git cat-file -e <release>:<file> — لو موجود، ما تتكتبش فوقه.
//   وملف جديد باسم جديد، وجداوله ومساره باسم جديد كمان (مفيش اسم جدول مشترك بين موديولين).
//
const D = require('./db');
let MEV = null; try { MEV = require('./moneyevents'); } catch (e) { MEV = null; }

let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS debt_plans(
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
  CREATE TABLE IF NOT EXISTS debt_installments(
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
  CREATE INDEX IF NOT EXISTS debt_installments_plan ON debt_installments(plan, seq);
  CREATE INDEX IF NOT EXISTS debt_installments_due ON debt_installments(status, due_date);
  CREATE INDEX IF NOT EXISTS debt_plans_party ON debt_plans(party, status);
  -- UJ-INSTALL-LEDGER (قرار محمد ٢٢ ديسمبر — الخيار ب): فاتورة واحدة بالإجمالي وقت التعاقد + إشعار دائن/مدين عند الإلغاء أو التعديل.
  -- الفاتورة مرة واحدة بس لكل contract_ref (فهرس فريد جزئي) — لو العقد اتولد تاني مش بتتكرر.
  CREATE TABLE IF NOT EXISTS debt_invoices(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_ref TEXT NOT NULL,
    plan TEXT NOT NULL,
    party TEXT NOT NULL,
    provider TEXT,
    kind TEXT NOT NULL,
    total REAL NOT NULL,
    currency TEXT,
    status TEXT NOT NULL DEFAULT 'صادرة',
    issued_at TEXT,
    reason TEXT,
    created_by TEXT,
    created_at TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS installment_invoice_once ON debt_invoices(contract_ref) WHERE kind='فاتورة';
  CREATE INDEX IF NOT EXISTS debt_invoices_plan ON debt_invoices(plan);`);
  // FND-02 (2026-12-22): وسم بيانات الاختبار على جداول الأقساط — من غيره خطط التيست بتظهر في التقادم والدفتر.
  for (const tb of ['debt_plans', 'debt_installments', 'debt_invoices']) {
    try { const cols = new Set(D.db.prepare('PRAGMA table_info("' + tb + '")').all().map((c) => c.name));
      if (!cols.has('is_test')) D.db.exec('ALTER TABLE "' + tb + '" ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* العمود موجود أو الجدول لسه */ }
  }
  _ok = true;
}

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const today = () => String(D.now() || '').slice(0, 10);
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
// FND-02: وسم بيانات الاختبار. is_test بيتخزن نص ('1.0') فالمقارنة بمفتاح db.js الوحيد TEST_FILTER_SQL مش =1.
// RAW-INSERT-USES-SAME-FLAG (١ يناير ٢٠٢٧): الوسم من نفس قاعدة D.insert — علامة صاحب العملية مش علامة البيئة.
const TESTF = () => { try { return (typeof D.isTestStamp === 'function') ? D.isTestStamp() : 0; } catch (e) { return 0; } };
const NO_TEST = (tbl, alias) => {
  try {
    if (typeof D.isTestEnv === 'function' && D.isTestEnv()) return '';
    if (typeof D.testFilterOn === 'function' && !D.testFilterOn()) return '';
    if (typeof D.hasTestCol === 'function' && !D.hasTestCol(tbl)) return '';
    const a = alias || tbl;
    const sql = String(D.TEST_FILTER_SQL || "CAST(ifnull(is_test,'0') AS INTEGER)=0").replace(/\bis_test\b/g, a + '.is_test');
    return ' AND (' + sql + ') ';
  } catch (e) { return ''; }
};

function nextCode() {
  // CODE-SEQUENCE-COLLIDES-ACROSS-TEST-AND-REAL (١ يناير ٢٠٢٧): قراءة بلا فلتر — صفوف الاختبار والحقيقية مع بعض.
  const _uf = (typeof D.withTest === 'function') ? D.withTest : (fn) => fn();
  const r = _uf(() => D.db.prepare("SELECT code FROM debt_plans WHERE code LIKE 'INS-%' ORDER BY id DESC LIMIT 1").get());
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
// 2026-12-22 (قرار محمد 222124503): «مفيش ائتمان عندي. الصح شيل الكود اللي بيكتب فيهم مش إنشاء الجداول».
// الكاتب في جداول الديون (debt_plans · debt_installments · debt_invoices) بيتشال، والاسم والمسار بيفضلوا:
// القراءة شغالة وبترجع فاضي، وأي كتابة بترجع 410 برسالة واضحة بدل ما تكتب في الفراغ.
const WRITE_OFF = true;
const OFF_ERR = Object.assign(new Error('خطط التزام الأقساط موقوفة بقرار: مفيش ائتمان. القراءة متاحة والكتابة مقفولة.'), { status: 410, code: 'DEBT_PLANS_OFF' });
function assertWritable() { if (WRITE_OFF) throw OFF_ERR; }

function createPlan(input, u) {
  assertWritable();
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
    const tf = TESTF();
    D.db.prepare('INSERT INTO debt_plans(code,party,op_code,total,count,currency,start_date,status,provider,fee_pct,note,created_by,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, party, b.op_code ? String(b.op_code) : null, total, count, cur, start, 'نشط',
        b.provider ? String(b.provider).slice(0, 60) : null, b.fee_pct == null || b.fee_pct === '' ? null : N(b.fee_pct),
        b.note ? String(b.note).slice(0, 300) : null, WHO(u), at, tf);
    const ins = D.db.prepare('INSERT INTO debt_installments(plan,seq,due_date,amount,status,is_test) VALUES(?,?,?,?,?,?)');
    for (const r of rows) ins.run(code, r.seq, r.due_date, r.amount, 'مستحق', tf);
    D.audit(WHO(u), 'installment_plan', 'debt_plans', code, { party, total, count, provider: b.provider || null });
  });
  return view(code);
}

function planRow(code) { ensure(); return D.db.prepare('SELECT * FROM debt_plans WHERE code=?').get(String(code || '')); }
function rowsOf(code) { return D.db.prepare('SELECT * FROM debt_installments WHERE plan=? ORDER BY seq').all(String(code || '')); }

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
    invoices: invoicesOf(p.code),
    installments: rows,
  };
}

// تعليم المتأخر: أي قسط «مستحق» وتاريخه قبل النهارده
function refreshOverdue(asOf) {
  assertWritable();
  ensure();
  const d = String(asOf || today()).slice(0, 10);
  const r = D.db.prepare("UPDATE debt_installments SET status='متأخر' WHERE status='مستحق' AND due_date < ?").run(d);
  return Number((r && r.changes) || 0);
}

function overdueOf(party) {
  ensure();
  const rows = D.db.prepare("SELECT * FROM debt_installments WHERE status='متأخر' AND plan IN (SELECT code FROM debt_plans WHERE party=?)").all(String(party || ''));
  return { amount: r2(rows.reduce((a, r) => a + (r2(r.amount) - r2(r.paid_amount)), 0)), count: rows.length, rows };
}

function overdueAll() {
  ensure();
  const rows = D.db.prepare(`SELECT i.*, p.party, p.currency FROM debt_installments i JOIN debt_plans p ON p.code=i.plan
    WHERE i.status='متأخر'` + NO_TEST('debt_plans', 'p') + NO_TEST('debt_installments', 'i') + ` ORDER BY i.due_date ASC LIMIT 500`).all();
  return rows.map((r) => ({ plan: r.plan, party: r.party, party_name: partyName(r.party), seq: r.seq, due_date: r.due_date, amount: r2(r.amount), left: r2(r2(r.amount) - r2(r.paid_amount)), currency: r.currency || 'جنيه' }));
}

// الالتزام المفتوح على العميل = مجموع المتبقي في كل الأقساط (بيتضم لالتزام حد الائتمان)
function exposureOf(party) {
  try {
    ensure();
    const rows = D.db.prepare(`SELECT i.amount, i.paid_amount FROM debt_installments i JOIN debt_plans p ON p.code=i.plan
      WHERE p.party=? AND p.status<>'ملغي'` + NO_TEST('debt_plans', 'p') + NO_TEST('debt_installments', 'i')).all(String(party || ''));
    return r2(rows.reduce((a, r) => a + (r2(r.amount) - r2(r.paid_amount)), 0));
  } catch (e) { return 0; }
}

// سداد قسط: بيسجل الحدث في money_events جوه نفس الـtx (المبلغ قد يكون جزئي)
function pay(code, seq, input, u) {
  assertWritable();
  ensure();
  const b = input || {};
  const p = planRow(code);
  if (!p) throw Object.assign(new Error('خطة الأقساط غير موجودة'), { status: 404 });
  if (p.status === 'ملغي') throw Object.assign(new Error('الخطة ملغاة'), { status: 400 });
  const row = D.db.prepare('SELECT * FROM debt_installments WHERE plan=? AND seq=?').get(String(code), Math.trunc(N(seq)));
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
    D.db.prepare('UPDATE debt_installments SET paid_amount=?, paid_at=?, paid_by=?, pay_ref=?, status=? WHERE plan=? AND seq=?')
      .run(paid, at, WHO(u), b.ref ? String(b.ref).slice(0, 80) : null, full ? 'مسدد' : row.status, String(code), row.seq);
    if (MEV) MEV.record({ op: p.op_code || p.code, kind: 'installment_pay', amount, actor: WHO(u), ref: String(code) + '/' + row.seq, note: 'سداد قسط ' + row.seq + ' من ' + p.count + (full ? ' (كامل)' : ' (جزئي)') });
    D.audit(WHO(u), 'installment_pay', 'debt_plans', String(code), { seq: row.seq, amount, left: r2(left - amount), full });
    const st = D.db.prepare("SELECT COUNT(*) c FROM debt_installments WHERE plan=? AND status<>'مسدد'").get(String(code));
    if (!Number(st.c)) D.db.prepare("UPDATE debt_plans SET status='مكتمل' WHERE code=?").run(String(code));
  });
  return view(code);
}

// عقد الالتزام: بيتولد من بيانات الخطة وبيتسجل إنه اتولد وامتى وبمين
function contract(code, u) {
  assertWritable();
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
    D.db.prepare('UPDATE debt_plans SET contract_at=?, contract_by=?, contract_ref=? WHERE code=?').run(D.now(), WHO(u), ref, String(code));
    D.audit(WHO(u), 'installment_contract', 'debt_plans', String(code), { ref, total: v.total, count: v.count });
  });
  // UJ-INSTALL-LEDGER (قرار محمد — الخيار ب): فاتورة واحدة بالإجمالي وقت التعاقد، مربوطة بالعميل والشركة الوسيطة
  let invoice = null;
  try { invoice = ensureContractInvoice(code, u).invoice; } catch (e) { console.error('installment invoice', e && e.message); }
  return { ref, text, at: D.now(), by: WHO(u), invoice };
}

// مرجع العقد هو مفتاح الفاتورة: نفس المرجع = نفس العقد = فاتورة واحدة بس
function contractRefOf(p) { return String((p && p.contract_ref) || ('CTR-' + String((p && p.code) || '').replace(/^INS-/, ''))); }

function invoicesOf(code) {
  ensure();
  return D.db.prepare('SELECT * FROM debt_invoices WHERE plan=? ORDER BY id ASC').all(String(code || '')).map((r) => ({
    id: r.id, contract_ref: r.contract_ref, kind: r.kind, total: r2(r.total), currency: r.currency || 'جنيه',
    status: r.status, issued_at: r.issued_at, reason: r.reason || null, created_by: r.created_by || null,
  }));
}

// فاتورة التعاقد: بتتولد مرة واحدة لكل contract_ref — الاستدعاء التاني بيرجع نفس الفاتورة مش بيعمل غيرها
function ensureContractInvoice(code, u) {
  assertWritable();
  ensure();
  const p = planRow(code);
  if (!p) throw Object.assign(new Error('خطة الأقساط غير موجودة'), { status: 404 });
  const ref = contractRefOf(p);
  const found = D.db.prepare("SELECT * FROM debt_invoices WHERE contract_ref=? AND kind='فاتورة'").get(ref);
  if (found) return { created: false, invoice: invoicesOf(code).find((x) => x.id === found.id) };
  const at = String(p.contract_at || D.now());
  D.tx(() => {
    D.db.prepare("INSERT INTO debt_invoices(contract_ref,plan,party,provider,kind,total,currency,status,issued_at,created_by,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(ref, String(p.code), String(p.party), p.provider ? String(p.provider) : null, 'فاتورة', r2(p.total), String(p.currency || 'جنيه'), 'صادرة', at, WHO(u), D.now(), TESTF());
    if (MEV) MEV.record({ op: p.op_code || p.code, kind: 'installment_invoice', amount: r2(p.total), actor: WHO(u), ref, note: 'فاتورة أقساط بالإجمالي وقت التعاقد' });
    D.audit(WHO(u), 'installment_invoice', 'debt_invoices', ref, { plan: p.code, total: r2(p.total), provider: p.provider || null });
  });
  return { created: true, invoice: invoicesOf(code).find((x) => x.contract_ref === ref && x.kind === 'فاتورة') };
}

// إشعار دائن/مدين: تعديل على الالتزام من غير ما نلمس الفاتورة الأصلية
function issueNote(code, input, u) {
  assertWritable();
  ensure();
  const b = input || {};
  const p = planRow(code);
  if (!p) throw Object.assign(new Error('خطة الأقساط غير موجودة'), { status: 404 });
  const kind = String(b.kind || '');
  if (kind !== 'إشعار دائن' && kind !== 'إشعار مدين') throw Object.assign(new Error('نوع الإشعار: إشعار دائن أو إشعار مدين'), { status: 400 });
  const amount = r2(b.amount);
  if (!(amount > 0)) throw Object.assign(new Error('اكتب مبلغ الإشعار'), { status: 400 });
  const ref = contractRefOf(p);
  const at = String(b.at || D.now());
  const reason = b.reason ? String(b.reason).slice(0, 300) : null;
  D.tx(() => {
    D.db.prepare('INSERT INTO debt_invoices(contract_ref,plan,party,provider,kind,total,currency,status,issued_at,reason,created_by,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(ref, String(p.code), String(p.party), p.provider ? String(p.provider) : null, kind, amount, String(p.currency || 'جنيه'), 'صادرة', at, reason, WHO(u), D.now(), TESTF());
    if (MEV) MEV.record({ op: p.op_code || p.code, kind: kind === 'إشعار دائن' ? 'installment_credit_note' : 'installment_debit_note', amount, actor: WHO(u), ref, note: reason || kind });
    D.audit(WHO(u), 'installment_note', 'debt_invoices', ref, { plan: p.code, kind, amount, reason });
  });
  return { ok: true, kind, amount, contract_ref: ref, invoices: invoicesOf(code) };
}

// إلغاء الخطة: إشعار دائن بالمتبقي (المدفوع إيراده بيفضل، والمتبقي هو اللي بيتلغى) — الفاتورة الأصلية ماتتلمسش
function cancelPlan(code, input, u) {
  assertWritable();
  ensure();
  const b = input || {};
  const v = view(code);
  if (!v) throw Object.assign(new Error('خطة الأقساط غير موجودة'), { status: 404 });
  if (v.status === 'ملغي') throw Object.assign(new Error('الخطة ملغاة بالفعل'), { status: 400 });
  const left = r2(v.total - v.paid);
  const at = String(b.at || D.now());
  D.tx(() => {
    D.db.prepare("UPDATE debt_plans SET status='ملغي' WHERE code=?").run(String(code));
    D.db.prepare("UPDATE debt_installments SET status='ملغي' WHERE plan=? AND status<>'مسدد'").run(String(code));
    if (MEV) MEV.record({ op: v.op_code || v.code, kind: 'installment_cancel', amount: left, actor: WHO(u), ref: contractRefOf(planRow(code)), note: b.reason ? String(b.reason).slice(0, 300) : 'إلغاء خطة أقساط' });
    D.audit(WHO(u), 'installment_cancel', 'debt_plans', String(code), { left, paid: v.paid });
  });
  let note = null;
  if (left > 0) note = issueNote(code, { kind: 'إشعار دائن', amount: left, reason: b.reason || 'إلغاء خطة الأقساط — إشعار دائن بالمتبقي', at }, u);
  return { ok: true, canceled: true, credit_note: note ? note.amount : 0, view: view(code) };
}

const READERS = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'operations', 'ops_mgr', 'sales'];
const WRITERS = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'sales'];

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad, nf } = ctx;
  if (p[0] !== 'debt-plans') return false;
  if (!u) throw forbid('سجّل الدخول');
  const role = String(u.role || '');
  if (!READERS.includes(role)) throw forbid('الأقساط للمالية والإدارة والمبيعات والتشغيل');
  if (method !== 'GET') { send(res, 410, { ok: false, code: 'DEBT_PLANS_OFF', error: 'خطط التزام الأقساط موقوفة بقرار: مفيش ائتمان. القراءة متاحة والكتابة مقفولة.', error_en: 'Installment plans are disabled by decision: no credit policy. Read-only.' }); return true; }
  if (method === 'GET' && !p[1]) {
    // refreshOverdue() بيكتب — مابيتشغّلش والكتابة موقوفة
    const party = String(url.searchParams.get('party') || '').trim();
    if (party) {
      const plans = D.db.prepare('SELECT code FROM debt_plans WHERE party=? ORDER BY id DESC').all(party).map((r) => view(r.code));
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
  if (method === 'POST' && p[1] && p[2] === 'invoice') {   // فاتورة التعاقد — مرة واحدة لكل contract_ref
    if (!WRITERS.includes(role)) throw forbid('فاتورة الأقساط للمالية والإدارة والمبيعات');
    send(res, 200, ensureContractInvoice(decodeURIComponent(p[1]), u));
    return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'notes') {   // إشعار دائن / مدين
    if (!WRITERS.includes(role)) throw forbid('إشعارات الأقساط للمالية والإدارة والمبيعات');
    const b = await readBody(req);
    send(res, 200, issueNote(decodeURIComponent(p[1]), b, u));
    return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'cancel') {   // إلغاء الخطة = إشعار دائن بالمتبقي
    if (!WRITERS.includes(role)) throw forbid('إلغاء خطة الأقساط للمالية والإدارة والمبيعات');
    const b = await readBody(req);
    send(res, 200, cancelPlan(decodeURIComponent(p[1]), b, u));
    return true;
  }
  throw nf();
}

module.exports = { ensure, createPlan, view, pay, contract, refreshOverdue, overdueOf, overdueAll, exposureOf, ensureContractInvoice, invoicesOf, issueNote, cancelPlan, contractRefOf, route, READERS, WRITERS };
