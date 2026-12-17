'use strict';
// invoices.js — الفواتير والتحصيل وسقف الائتمان (نسخة أولى — تيست فقط).
// ملف مستقل: جداوله الخاصة، ومش بيكتب في أي جدول تاني غير audit (سطر تدقيق).
// التربيط: server.js ← /api/invoices/* .
// مفيش أي إرسال للمصلحة (ETA): الحالة بتتسجل محليًا، والإرسال مقفول على ETA_MODE=live + مفاتيح موجودة، ومحدش بينداه.

const path = require('node:path');
// 2026-12-17 (بند ٣): اتصال واحد للتطبيق كله. قبل كده الملف ده كان بيفتح اتصال SQLite تاني على نفس الملف،
// وكل كتابة فلوس كانت بتتم جوّه D.tx على الاتصال التاني — فالـROLLBACK ما كانش بيرجّعها.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const D = require('./db');
const db = D.db;   // الـPRAGMA (WAL / foreign_keys / busy_timeout) بيتظبط في db.js بنفس القيم.

const now = () => new Date().toISOString();
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- schema ----------
db.exec(`
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  op_code TEXT,
  party_code TEXT,
  party_name TEXT,
  issue_date TEXT NOT NULL,
  due_date TEXT,
  currency TEXT DEFAULT 'جنيه',
  subtotal REAL NOT NULL DEFAULT 0,
  vat_rate REAL NOT NULL DEFAULT 0,
  vat_amount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'صادرة',
  notes TEXT,
  is_test INTEGER DEFAULT 1,
  eta_status TEXT DEFAULT 'not_sent',
  eta_uuid TEXT,
  service_code TEXT,
  vat_base TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS invoice_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  description TEXT NOT NULL,
  qty REAL,
  unit TEXT,
  unit_price REAL,
  line_total REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS invoice_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL,
  at TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT DEFAULT 'جنيه',
  method TEXT,
  reference TEXT,
  note TEXT,
  received_by TEXT
);
CREATE TABLE IF NOT EXISTS invoice_counters (
  scope TEXT PRIMARY KEY,
  last_no INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS client_credit_limits (
  party_code TEXT PRIMARY KEY,
  limit_amount REAL NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'جنيه',
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  set_by TEXT,
  set_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_inv_party ON invoices(party_code);
CREATE INDEX IF NOT EXISTS ix_inv_op ON invoices(op_code);
CREATE INDEX IF NOT EXISTS ix_invpay_no ON invoice_payments(invoice_no);
`);

// migration: عمود نوع الخدمة (الجدول ممكن يكون موجود من نسخة أقدم)
try {
  const _cols = db.prepare("PRAGMA table_info(invoices)").all().map((c) => c.name);
  if (!_cols.includes('service_code')) db.exec('ALTER TABLE invoices ADD COLUMN service_code TEXT');
  if (!_cols.includes('vat_base')) db.exec('ALTER TABLE invoices ADD COLUMN vat_base TEXT');
} catch (e) { console.error('invoices migrate:', e.message); }

const CREDIT_WARN = 0.7;

// 2026-12-12 (قرار محمد): الوعاء بيتحدد بنوع الخدمة، مش إعداد واحد للكل.
// settings.vat_base_by_service = { "<service_code>": "total" | "commission" | "exempt" }
// مفيش قيمة افتراضية: النوع اللي مش محدد → ضريبة صفر + «وعاء الضريبة مش محدد».
function vatBaseFor(serviceCode) {
  let map = setting('vat_base_by_service');
  for (let i = 0; i < 3 && typeof map === 'string'; i++) { try { map = JSON.parse(map); } catch (e) { map = null; break; } }
  if (!map || typeof map !== 'object') return { set: false, base: null };
  const v = String(map[serviceCode] || '').trim().toLowerCase();
  if (!v) return { set: false, base: null };
  if (!['total', 'commission', 'exempt'].includes(v)) return { set: false, base: null, invalid: v };
  return { set: true, base: v };
}   // نفس نسبة credit_warn الموجودة في الإعدادات

function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }
function setting(k) { const s = settings(); return s[k] == null ? null : s[k]; }

function nextNo(prefix, scope) {
  const row = db.prepare('SELECT last_no FROM invoice_counters WHERE scope=?').get(scope);
  const next = (row ? row.last_no : 0) + 1;
  db.prepare('INSERT INTO invoice_counters(scope,last_no) VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET last_no=excluded.last_no').run(scope, next);
  return prefix + String(next).padStart(6, '0');
}

function audit(user, action, code, detail) {
  try {
    db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
      .run(now(), user || 'system', action, 'invoices', code, JSON.stringify(detail || {}), null);
  } catch (e) { /* التدقيق مش بيمنع العملية */ }
}

// ---------- قراءة النقلة المحسوبة ----------
function computedOp(opCode) {
  try {
    const c = require('./compute').computeAll();
    return (c && c.maps && c.maps.ops && c.maps.ops.get(opCode)) || null;
  } catch (e) { return null; }
}

// بنود الفاتورة من حقول النقلة المحسوبة. أي فرق بين مجموع البنود والإجمالي بيتحوّل لبند واحد صريح.
function linesFor(o) {
  const cur = o.c_cur || 'جنيه';
  const qty = o._qc != null ? o._qc : (o.qty_plan != null ? +o.qty_plan : null);
  const unit = (/طن/.test(String(o.c_calc || o.calc || ''))) ? 'طن' : 'نقلة';   // EX-100: الوحدة من طريقة الحساب الفعلية (c_calc فاضي على نقلات الوزن)
  const out = [];
  const push = (desc, q, u, up, tot) => { if (tot == null) return; if (Math.abs(r2(tot)) < 0.005) return; out.push({ description: desc, qty: q, unit: u, unit_price: up, line_total: r2(tot) }); };
  const base = N(o.c_rate) * (qty != null && qty > 0 ? qty : 1);
  push('نولون النقل', qty, unit, N(o.c_rate), base);
  push('بياتات', null, null, null, N(o.c_overnight));
  push('عطلة', null, null, null, N(o.c_det));
  push('رسوم طريق', null, null, null, N(o.c_road));
  if (o.commission_amt != null && N(o.commission_amt) > 0) push('عمولة ديزل', null, null, null, N(o.commission_amt));
  // EX-108 (قرار محمد 2026-12-12): الرسوم الإدارية سطر صريح على نولون النقل، قبل الضريبة.
  // النسبة من الإعداد admin_fee_pct — مش مكتوبة في الكود. لو صفر، السطر مايظهرش خالص.
  const afp = N((settings() || {}).admin_fee_pct);
  const adminAmt = afp > 0 ? r2(base * afp) : 0;
  const sub0 = r2(o.client_price != null ? N(o.client_price) : out.reduce((s, l) => s + l.line_total, 0));
  const sum0 = r2(out.reduce((s, l) => s + l.line_total, 0));
  let lines = out;
  let subtotal = sub0;
  if (Math.abs(sum0 - sub0) > 0.01) {
    lines = [{ description: 'قيمة النقل (الإجمالي المحسوب على النقلة)', qty: null, unit: null, unit_price: null, line_total: sub0 }];
  }
  if (adminAmt > 0) {
    const pctTxt = String(Math.round(afp * 1000) / 10);
    lines = lines.concat([{ description: 'رسوم إدارية ' + pctTxt + '٪', qty: null, unit: null, unit_price: null, line_total: adminAmt }]);
    subtotal = r2(subtotal + adminAmt);
  }
  return { currency: cur, subtotal, lines };
}

// 2026-12-17 (بند ٤ + ٥): إلغاء دفعة باعتماد مزدوج + مفتاح منع التكرار. الإضافة تراكمية — مفيش مسح ولا تعديل بيانات.
let _voidMig = false;
function migrateVoids() {
  if (_voidMig) return;
  try {
    // سطر action_log جزء من الإلغاء — لازم الجدول يكون موجود قبل ما نعتمد عليه.
    try { require('./actionlog').ensure(); } catch (e2) {}
    const cols = db.prepare('PRAGMA table_info(invoice_payments)').all().map((c) => c.name);
    if (!cols.length) return;
    if (!cols.includes('voided_at')) db.exec('ALTER TABLE invoice_payments ADD COLUMN voided_at TEXT');
    if (!cols.includes('voided_by')) db.exec('ALTER TABLE invoice_payments ADD COLUMN voided_by TEXT');
    if (!cols.includes('void_reason')) db.exec('ALTER TABLE invoice_payments ADD COLUMN void_reason TEXT');
    if (!cols.includes('idem_key')) db.exec('ALTER TABLE invoice_payments ADD COLUMN idem_key TEXT');
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS ux_inv_pay_idem ON invoice_payments(invoice_no, idem_key) WHERE idem_key IS NOT NULL");
    db.exec("CREATE TABLE IF NOT EXISTS invoice_payment_voids (id INTEGER PRIMARY KEY AUTOINCREMENT, payment_id INTEGER NOT NULL, invoice_no TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'معلق', requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT)");
    _voidMig = true;
  } catch (e) { console.error('migrateVoids:', e && e.message); }
}
migrateVoids();

function paidOf(invoiceNo) {
  const r = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no=? AND COALESCE(voided_at,'')=''").get(invoiceNo);
  return r2(r ? r.s : 0);
}
function outstandingOf(inv) { return r2(N(inv.total) - paidOf(inv.invoice_no)); }

function partyOutstanding(partyCode) {
  const rows = db.prepare("SELECT invoice_no,total FROM invoices WHERE party_code=? AND status='صادرة'").all(partyCode);
  return r2(rows.reduce((s, r) => s + outstandingOf(r), 0));
}

// 2026-12-12 (قرار محمد): السقف الافتراضي لكل عميل = ٠، والصفر بيمنع مش بيعدّي.
// مفيش صف = سقف صفر. السقف بيتفتح بقرار من المحاسب أو الإدارة بس.
function creditCheck(partyCode, addAmount) {
  let lim = db.prepare('SELECT * FROM client_credit_limits WHERE party_code=? AND active=1').get(partyCode);
  if (!lim) {   // EX-107: السقف الحقيقي بيتكتب على الطرف (parties) وفيه شاشة بتملاه — الجدول التاني احتياطي
    try { const p = db.prepare('SELECT credit_limit, credit_days FROM parties WHERE code=?').get(partyCode); if (p && N(p.credit_limit) > 0) lim = { limit_amount: N(p.credit_limit), currency: 'جنيه', set_by: 'parties', set_at: null, from_parties: true, credit_days: p.credit_days }; } catch (e) { /* الطرف مش موجود */ }
  }
  const outstanding = partyOutstanding(partyCode);
  const after = r2(outstanding + N(addAmount));
  const limit = lim ? N(lim.limit_amount) : 0;
  const pct = limit > 0 ? after / limit : (after > 0 ? Infinity : 0);
  return {
    has_limit: !!lim, limit, currency: (lim && lim.currency) || 'جنيه',
    outstanding, after,
    pct: pct === Infinity ? null : Math.round(pct * 1000) / 10,
    warn: limit > 0 && pct >= CREDIT_WARN,
    block: after > limit,
    opened_by: lim && lim.set_by ? lim.set_by : null,
    opened_at: lim && lim.set_at ? lim.set_at : null
  };
}

// ---------- إنشاء فاتورة من نقلة ----------
const CASH_TERMS = ['on_delivery', 'دفع عند التسليم', 'advance', 'كاش', 'نقدي', 'فوري', 'عند التسليم'];
const CREDIT_TERMS = /آجل|اجل|credit|تقسيط|days/i;
function payTermsOf(o) {
  const own = String((o && o.pay_terms) || '').trim();
  let pt = own;
  if (!pt && o && o.offer) { try { const r = db.prepare('SELECT pay_terms FROM offers WHERE code=?').get(o.offer); pt = String((r && r.pay_terms) || '').trim(); } catch (e) { pt = ''; } }   // الصف المحسوب مش شايل pay_terms
  if (!pt && o && o.client) {   // مفيش pay_terms على الطرف: نستدل من إعداد الائتمان — سقف أو أيام آجل = عميل آجل
    try { const r = db.prepare('SELECT credit_limit, credit_days FROM parties WHERE code=?').get(o.client); if (r && (N(r.credit_limit) > 0 || N(r.credit_days) > 0)) pt = 'آجل'; } catch (e) { pt = ''; }
  }
  if (!pt) return 'unknown';
  if (CASH_TERMS.includes(pt)) return 'cash';
  if (CREDIT_TERMS.test(pt)) return 'credit';
  return 'unknown';
}
function createFromOp({ opCode, dueDays, user, notes }) {
  const o = computedOp(opCode);
  if (!o) { const e = new Error('النقلة غير موجودة أو مش محسوبة'); e.status = 404; throw e; }
  const dup = db.prepare("SELECT invoice_no FROM invoices WHERE op_code=? AND status='صادرة'").get(opCode);
  if (dup) { const e = new Error('فيه فاتورة صادرة بالفعل للنقلة دي: ' + dup.invoice_no); e.status = 409; e.invoice_no = dup.invoice_no; throw e; }
  const { currency, subtotal, lines } = linesFor(o);
  if (!lines.length || subtotal <= 0) { const e = new Error('النقلة مفيهاش مبلغ عميل محسوب — الفاتورة مش هتتولد على رقم مش موجود'); e.status = 400; throw e; }
  // EX-105 (قرار محمد 2026-12-12): السقف أداة إدارية للعميل الآجل بس. الكاش/الدفع عند التسليم مش محتاج سقف،
  // وطريقة الدفع لو مش مسجلة أو مش مفهومة: نقف ونسأل — مش نعدّي.
  const _terms = payTermsOf(o);
  if (_terms === 'unknown') {
    const e = new Error('طريقة الدفع مش مسجلة على النقلة ولا على العميل «' + (o.client || '') + '» — حدّدها (كاش/عند التسليم أو آجل) قبل إصدار الفاتورة.');
    e.status = 400; throw e;
  }
  const cr = _terms === 'cash' ? { block: false, cash: true } : creditCheck(o.client, subtotal);
  if (cr.block) {
    const who = 'السقف بيتفتح بقرار من المحاسب أو مدير الحسابات أو مدير النظام (POST /api/invoices/limits).';
    const e = new Error(cr.limit > 0
      ? 'سقف الائتمان اتعدّى: المستحق الحالي ' + cr.outstanding + ' + الفاتورة ' + subtotal + ' = ' + cr.after + ' مقابل سقف ' + cr.limit + ' ' + cr.currency + '. ' + who
      : 'العميل ' + (o.client || '') + ' سقفه الافتراضي ٠ — مفيش استلاف ولا تقسيط قبل ما حد يفتحله سقف. ' + who);
    e.status = 409; e.credit = cr; throw e;
  }
  const serviceCode = String(o.c_calc || o.calc || 'trip_lump').trim() || 'trip_lump';
  const vb = vatBaseFor(serviceCode);
  // 2026-12-12 (قرار محمد): الوعاء بيتحفظ على الفاتورة وقت الإصدار — الإعداد العام للفواتير الجديدة بس،
  // والفاتورة الصادرة معناها ما يتغيّرش لو الإعداد اتغيّر بعد كده.
  const vatBase = vb.set ? vb.base : 'undetermined';
  const vatRate = (o.c_vat_rate != null && o.c_vat_rate !== '' ? N(o.c_vat_rate) : N(setting('vat_rate') || 0.14));
  let vatAmount = 0;
  if (vb.set && vb.base !== 'exempt') {
    const vatBaseAmount = vb.base === 'total' ? subtotal : N(o.commission_amt);
    vatAmount = r2(vatBaseAmount * vatRate);
  }
  const total = r2(subtotal + vatAmount);
  const issue = now().slice(0, 10);
  const due = dueDays != null && dueDays !== '' ? new Date(Date.now() + (N(dueDays) * 86400000)).toISOString().slice(0, 10) : null;
  let invNo = null;
  D.tx(() => {
    invNo = nextNo('INV-' + issue.slice(0, 4) + '-', 'inv-' + issue.slice(0, 4));
    db.prepare(`INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,subtotal,vat_rate,vat_amount,total,status,notes,is_test,eta_status,vat_base,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(invNo, opCode, o.client || null, o.client_name || null, issue, due, currency,
      subtotal, vatRate, vatAmount, total, 'صادرة', notes || null, o.is_test ? 1 : 0, 'not_sent', vatBase, user, now());
    db.prepare('UPDATE invoices SET service_code=? WHERE invoice_no=?').run(serviceCode, invNo);
    let n = 0;
    for (const l of lines) {
      n += 1;
      db.prepare('INSERT INTO invoice_lines(invoice_no,line_no,description,qty,unit,unit_price,line_total) VALUES(?,?,?,?,?,?,?)')
        .run(invNo, n, l.description, l.qty, l.unit, l.unit_price, l.line_total);
    }
    audit(user, 'invoice_issue', invNo, { op_code: opCode, total, service_code: serviceCode, vat_base: vatBase });
  });
  return { invoice_no: invNo, credit: cr };
}

// ---------- طباعة ----------
function money(x, cur) { return '<span dir="ltr" style="unicode-bidi:isolate;white-space:nowrap">' + (Number(x) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (cur || '') + '</span>'; }

function printHtml(inv) {
  const s = settings();
  const lines = db.prepare('SELECT * FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(inv.invoice_no);
  const pays = db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=? ORDER BY id').all(inv.invoice_no);
  const paid = paidOf(inv.invoice_no);
  const company = s.company_name || 'ديزل';
  // 2026-12-12: الرقم الضريبي مش بيتطبع غير لما يبقى مؤكَّد من المالك (settings.tax_no_confirmed=true).
  // السبب: قيمته مختلفة بين البيئتين (تيست 762-692-901 · برود 762-692-401) مقابل ETA_SELLER_TRN = 762692901.
  const taxNoRaw = s.company_tax_id || null;
  const taxConfirmed = s.tax_no_confirmed === true || s.tax_no_confirmed === 'true';
  const taxNo = taxConfirmed ? taxNoRaw : null;
  const cr = s.company_cr || null;
  const addr = s.company_address || null;
  // 2026-12-12 (قرار محمد): الفاتورة وثيقة بتصف نفسها — الوعاء بيتقرا من الفاتورة نفسها (invoices.vat_base)،
  // مش من إعدادات النهاردة. والقاعدة: «غير محدد» مستحيل تظهر جنبها ضريبة محصّلة.
  const VAT_BASE_LABEL = { total: 'إجمالي', commission: 'عمولة', exempt: 'معفى', undetermined: 'غير محدد' };
  const _ib = String(inv.vat_base == null ? '' : inv.vat_base).trim().toLowerCase();
  const _base = VAT_BASE_LABEL[_ib] ? _ib : 'undetermined';
  const _baseLabel = (_base === 'undetermined' && N(inv.vat_amount) > 0) ? 'محسوب وقت الإصدار' : VAT_BASE_LABEL[_base];
  const vatNote = ' — الوعاء: ' + _baseLabel;
  // 2026-12-17 (قرار محمد): صفر يبقى صفر — نسبة النقلة ٠ ما ترجعش لنسبة الإعداد العام في الطباعة
  const vatRateShow = (inv.vat_rate != null && inv.vat_rate !== '') ? Math.round(N(inv.vat_rate) * 1000) / 10 : Math.round(N(setting('vat_rate') || 0.14) * 1000) / 10;
  const rows = lines.map((l) => `<tr><td>${esc(l.description)}</td><td>${l.qty != null ? esc(l.qty) : '—'}</td><td>${esc(l.unit || '—')}</td><td>${l.unit_price != null ? money(l.unit_price, inv.currency) : '—'}</td><td>${money(l.line_total, inv.currency)}</td></tr>`).join('');
  const payRows = pays.length ? pays.map((p) => `<tr><td>${esc(p.at.slice(0, 10))}</td><td>${esc(p.method || '—')}</td><td><span dir="ltr" style="unicode-bidi:isolate">${esc(p.reference || '—')}</span></td><td>${money(p.amount, p.currency || inv.currency)}</td></tr>`).join('') : '<tr><td colspan="4">لا توجد دفعات مسجلة</td></tr>';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة ${esc(inv.invoice_no)}</title>
<style>
@page{size:A4;margin:14mm}
body{font-family:'Readex Pro','Noto Naskh Arabic',sans-serif;color:#15202b;font-size:11px;line-height:1.6}
.hd{display:flex;justify-content:space-between;border-bottom:2px solid #15202b;padding-bottom:8px;margin-bottom:12px}
h1{font-size:18px;margin:0}
.muted{color:#5b6b7c}
table{width:100%;border-collapse:collapse;margin:8px 0}
th,td{border:1px solid #c9d3dd;padding:5px 7px;text-align:right}
th{background:#eef2f6}
.tot{width:62%;margin-right:auto;table-layout:fixed}
.tot td{border:none;padding:2px 6px}
.tot .k{color:#5b6b7c}
.tot .v{font-variant-numeric:tabular-nums;white-space:nowrap}
.big{font-weight:700;border-top:1px solid #15202b}
.ft{margin-top:14px;border-top:1px solid #c9d3dd;padding-top:6px;font-size:9.5px;color:#5b6b7c}
</style></head><body>
<div class="hd"><div><h1>${esc(company)}</h1><div class="muted">${esc(addr || '')}</div>
<div class="muted">${taxNo ? 'الرقم الضريبي: <span dir="ltr" style="unicode-bidi:isolate">' + esc(taxNo) + '</span>' : 'الرقم الضريبي: قيد التأكيد'}${cr ? ' · سجل تجاري: <span dir="ltr" style="unicode-bidi:isolate">' + esc(cr) + '</span>' : ''}</div></div>
<div style="text-align:left"><h1>فاتورة</h1><div>رقم: <b dir="ltr" style="unicode-bidi:isolate">${esc(inv.invoice_no)}</b></div><div>التاريخ: <span dir="ltr" style="unicode-bidi:isolate">${esc(inv.issue_date)}</span></div>${inv.due_date ? `<div>الاستحقاق: <span dir="ltr" style="unicode-bidi:isolate">${esc(inv.due_date)}</span></div>` : ''}</div></div>
<table><tr><th style="width:70px">العميل</th><td>${esc(inv.party_name || inv.party_code || '—')}</td><th style="width:70px">النقلة</th><td><span dir="ltr" style="unicode-bidi:isolate">${esc(inv.op_code || '—')}</span></td></tr></table>
<table><thead><tr><th>البند</th><th style="width:60px">الكمية</th><th style="width:60px">الوحدة</th><th style="width:110px">السعر</th><th style="width:120px">الإجمالي</th></tr></thead><tbody>${rows}</tbody></table>
<table class="tot"><tr><td class="k">الإجمالي قبل الضريبة</td><td class="v">${money(inv.subtotal, inv.currency)}</td></tr>
<tr><td class="k">ضريبة القيمة المضافة (${vatRateShow}٪)${vatNote}</td><td class="v">${money(inv.vat_amount, inv.currency)}</td></tr>
<tr class="big"><td class="k">الإجمالي</td><td class="v">${money(inv.total, inv.currency)}</td></tr>
<tr><td class="k">المدفوع</td><td class="v">${money(paid, inv.currency)}</td></tr>
<tr><td class="k">المتبقي</td><td class="v">${money(r2(N(inv.total) - paid), inv.currency)}</td></tr></table>
<table><thead><tr><th>تاريخ الدفعة</th><th>الطريقة</th><th>المرجع</th><th>المبلغ</th></tr></thead><tbody>${payRows}</tbody></table>
<div class="ft">${esc(company)} — فاتورة ${esc(inv.invoice_no)} · صادرة في ${esc(inv.issue_date)} · الحالة: ${esc(inv.status)}</div>
</body></html>`;
}


// ---------- بند إضافي / خصم على الفاتورة بعد إنشائها (قرار main 2026-12-17) ----------
// القاعدة: التعديل بيتعمل بإيد بمبرر مكتوب. فوق ٥٪ من إجمالي الفاتورة أو ٥٠٬٠٠٠ جنيه: «معلق» لحد اعتماد مالي
// من مستخدم تاني (الأربع عيون). مفيش أي تعديل تلقائي على الفاتورة بسبب فرق الطريق أو أي سبب تاني.
db.exec(`CREATE TABLE IF NOT EXISTS invoice_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount REAL NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'معلق',
  needs_approval INTEGER NOT NULL DEFAULT 0,
  requested_by TEXT,
  requested_at TEXT,
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  applied INTEGER NOT NULL DEFAULT 0,
  applied_at TEXT,
  line_id INTEGER,
  is_test INTEGER DEFAULT 1
)`);
const ADJ_KINDS = ['خصم', 'بند إضافي'];
const ADJ_APPROVERS = ['admin', 'executive', 'acc_mgr', 'accountant'];
function adjThresholds() {
  const s = settings() || {};
  const pct = Number(s.edit_approval_pct == null ? 5 : s.edit_approval_pct);
  const amt = Number(s.edit_approval_amount == null ? 50000 : s.edit_approval_amount);
  return { pct: isFinite(pct) && pct > 0 ? pct : 5, amt: isFinite(amt) && amt > 0 ? amt : 50000 };
}
function adjNeedsApproval(inv, amount) {
  const t = adjThresholds(); const total = Math.abs(N(inv.total));
  const pctOfTotal = total > 0 ? (amount / total) * 100 : 100;
  return amount >= t.amt || pctOfTotal >= t.pct;
}
function adjustmentsOf(no) { return db.prepare('SELECT * FROM invoice_adjustments WHERE invoice_no=? ORDER BY id DESC').all(no); }
function pendingAdjustments() {
  return db.prepare("SELECT a.*, i.party_name, i.total AS invoice_total, i.currency FROM invoice_adjustments a LEFT JOIN invoices i ON i.invoice_no=a.invoice_no WHERE a.status=? ORDER BY a.id DESC").all('معلق');
}
// التطبيق: سطر صريح في الفاتورة + إعادة حساب الإجمالي. مفيش تعديل على النقلة ولا على السعر.
function applyAdjustment(inv, adj, user, finalStatus) {
  const sign = adj.kind === 'خصم' ? -1 : 1;
  const delta = r2(sign * N(adj.amount));
  const mx = db.prepare('SELECT COALESCE(MAX(line_no),0) m FROM invoice_lines WHERE invoice_no=?').get(inv.invoice_no);
  const lineNo = Number(mx && mx.m ? mx.m : 0) + 1;
  const sub0 = r2(N(inv.subtotal) + delta);
  const vat0 = String(inv.vat_base || '') === 'total' ? r2(sub0 * N(inv.vat_rate)) : r2(N(inv.vat_amount));
  const tot0 = r2(sub0 + vat0);
  const r = db.prepare('INSERT INTO invoice_lines(invoice_no,line_no,description,qty,unit,unit_price,line_total) VALUES(?,?,?,?,?,?,?)')
    .run(inv.invoice_no, lineNo, adj.kind + ' — ' + String(adj.reason || ''), null, null, null, delta);
  db.prepare('UPDATE invoices SET subtotal=?, vat_amount=?, total=? WHERE invoice_no=?').run(sub0, vat0, tot0, inv.invoice_no);
  db.prepare('UPDATE invoice_adjustments SET status=?, applied=1, applied_at=?, line_id=? WHERE id=?').run(finalStatus || 'منفذ', now(), Number(r.lastInsertRowid), adj.id);
  audit(user, 'invoice_adjust_apply', inv.invoice_no, { adj_id: adj.id, kind: adj.kind, amount: N(adj.amount), delta: delta, total: tot0, line_no: lineNo });
  return { total: tot0, subtotal: sub0, vat_amount: vat0, line_no: lineNo, delta: delta };
}

// ---------- الراوتر ----------
async function route({ res, p, method, u, send, bad, nf, req, readBody, forbid }) {
  const canSee = (user) => require('./moneydocs').allows(user, 'invoices', 'view');   // 2026-12-16: القرار من moneydocs (caps لو فيه صف صريح، وإلا نفس القايمة القديمة)
  if (method === 'GET' && (!p[1] || p[1] === 'list')) {
    if (!canSee(u)) throw forbid('الفواتير للمحاسب والإدارة والتشغيل بس');
    const q = String(new URL(req.url, 'https://x').searchParams.get('q') || '').trim();
    const rows = q
      ? db.prepare("SELECT * FROM invoices WHERE invoice_no LIKE ? OR op_code LIKE ? OR party_code LIKE ? ORDER BY id DESC LIMIT 200").all('%' + q + '%', '%' + q + '%', '%' + q + '%')
      : db.prepare('SELECT * FROM invoices ORDER BY id DESC LIMIT 200').all();
    send(res, 200, rows.map((r) => Object.assign({}, r, { paid: paidOf(r.invoice_no), outstanding: outstandingOf(r) })));
    return true;
  }
  if (method === 'POST' && p[1] === 'from-op') {
    if (!require('./moneydocs').allows(u, 'invoices', 'create')) throw forbid('إصدار الفاتورة للمحاسب والإدارة والتشغيل بس');
    const b = await readBody(req);
    const opCode = String((b && b.op_code) || '').trim();
    if (!opCode) throw bad('op_code مطلوب');
    try {
      const r = createFromOp({ opCode, dueDays: b && b.due_days, user: u.username, notes: b && b.notes });
      send(res, 200, Object.assign({ ok: true }, r));
    } catch (e) {
      if (e.status === 409 && e.credit) { send(res, 409, { error: e.message, code: 'CREDIT_LIMIT', credit: e.credit }); return true; }
      if (e.status) { send(res, e.status, { error: e.message, code: e.invoice_no ? 'INVOICE_EXISTS' : undefined, invoice_no: e.invoice_no }); return true; }
      throw e;
    }
    return true;
  }
  if (p[1] && p[2] === 'print' && method === 'GET') {
    if (!canSee(u)) throw forbid('طباعة الفاتورة للمحاسب والإدارة والتشغيل بس');
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(decodeURIComponent(p[1]));
    if (!inv) throw nf('الفاتورة غير موجودة');
    // 2026-12-17 (قرار محمد): الوعاء غير محدد = مفيش طباعة — الفاتورة ما تطلعش بضريبة بلا وعاء معروف
    if (String(inv.vat_base == null ? '' : inv.vat_base).trim().toLowerCase() === 'undetermined') {
      throw Object.assign(new Error('الفاتورة ' + inv.invoice_no + ' وعاء الضريبة فيها «غير محدد» — اضبط vat_base_by_service لنوع الخدمة (' + (inv.service_code || 'غير معروف') + ') قبل الطباعة.'), { status: 409 });
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(printHtml(inv));
    return true;
  }
  if (p[1] && p[2] === 'payments' && !p[3] && method === 'POST') {
    // 2026-12-17 (بند ١): صلاحية تسجيل الدفعة مالهاش علاقة بصلاحية العرض — operations/ops_mgr بيشوفوا ومش بيسجلوا.
    if (!require('./moneydocs').allows(u, 'invoices', 'pay')) throw forbid('تسجيل الدفعة اعتماد مالي — للمحاسب ومدير الحسابات والإدارة');
    migrateVoids();
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(decodeURIComponent(p[1]));
    if (!inv) throw nf('الفاتورة غير موجودة');
    const b = await readBody(req);
    const amount = r2(N(b && b.amount));
    if (!(amount > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
    const idem = String((b && b.idempotency_key) || '').trim().slice(0, 120) || null;
    if (idem) {
      const dup = db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=? AND idem_key=?').get(inv.invoice_no, idem);
      if (dup) { send(res, 200, { ok: true, duplicate: true, payment_id: Number(dup.id), invoice_no: inv.invoice_no, paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv) }); return true; }
    }
    let id = null;
    try {
      // 2026-12-17 (بند ٥): الفحص والكتابة في نفس المعاملة بـBEGIN IMMEDIATE — نداءين متزامنين = دفعة واحدة.
      D.tx(() => {
        const cur = outstandingOf(db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(inv.invoice_no));
        if (amount > cur + 0.005) { const e = new Error('المبلغ أكبر من المتبقي على الفاتورة (' + cur + ' ' + (inv.currency || '') + ')'); e.status = 400; e.code = 'OVERPAY'; e.outstanding = cur; throw e; }
        const r = db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,reference,note,received_by,idem_key) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(inv.invoice_no, now(), amount, inv.currency, String((b && b.method) || '').slice(0, 40) || null, String((b && b.reference) || '').slice(0, 80) || null, String((b && b.note) || '').slice(0, 200) || null, u.username, idem);
        id = Number(r.lastInsertRowid);
        const left = r2(cur - amount);
        if (left <= 0.005) db.prepare("UPDATE invoices SET status='مدفوعة' WHERE invoice_no=?").run(inv.invoice_no);
        else db.prepare("UPDATE invoices SET status='صادرة' WHERE invoice_no=? AND status='مدفوعة'").run(inv.invoice_no);
        audit(u.username, 'invoice_payment', inv.invoice_no, { amount, left, payment_id: id, idem_key: idem });
      }, 'immediate');
    } catch (e) {
      if (e && e.code === 'OVERPAY') { send(res, 400, { error: e.message, code: 'OVERPAY', outstanding: e.outstanding }); return true; }
      if (e && /UNIQUE/i.test(String(e.message || '')) && idem) {
        const dup = db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=? AND idem_key=?').get(inv.invoice_no, idem);
        if (dup) { send(res, 200, { ok: true, duplicate: true, payment_id: Number(dup.id), invoice_no: inv.invoice_no, paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv) }); return true; }
      }
      throw e;
    }
    send(res, 200, { ok: true, payment_id: id, invoice_no: inv.invoice_no, paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv) });
    return true;
  }
  // 2026-12-17 (بند ٤): إلغاء دفعة — مفيش حذف أبدًا. سبب مكتوب + اعتماد من مستخدم تاني + سطر في action_log.
  if (p[1] && p[2] === 'payments' && p[3] && p[4] === 'void' && !p[5] && method === 'POST') {
    if (!require('./moneydocs').allows(u, 'invoices', 'pay')) throw forbid('طلب إلغاء دفعة اعتماد مالي — للمحاسب ومدير الحسابات والإدارة');
    migrateVoids();
    const no = decodeURIComponent(p[1]);
    const pay = db.prepare('SELECT * FROM invoice_payments WHERE id=? AND invoice_no=?').get(Number(p[3]), no);
    if (!pay) throw nf('الدفعة غير موجودة');
    if (String(pay.voided_at || '')) throw bad('الدفعة ملغية بالفعل — ' + pay.voided_at);
    const b = await readBody(req);
    const reason = String((b && b.reason) || '').trim();
    if (reason.length < 10) throw bad('سبب الإلغاء مكتوب إلزامي (١٠ حروف على الأقل)');
    const open = db.prepare("SELECT * FROM invoice_payment_voids WHERE payment_id=? AND status='معلق'").get(Number(pay.id));
    if (open) throw bad('فيه طلب إلغاء معلق على الدفعة دي (# ' + open.id + ')');
    const r = db.prepare("INSERT INTO invoice_payment_voids(payment_id,invoice_no,reason,status,requested_by,requested_at) VALUES(?,?,?,'معلق',?,?)")
      .run(Number(pay.id), no, reason.slice(0, 500), u.username, now());
    const vid = Number(r.lastInsertRowid);
    audit(u.username, 'invoice_payment_void_request', no, { payment_id: Number(pay.id), void_id: vid, amount: N(pay.amount), reason: reason.slice(0, 200) });
    send(res, 200, { ok: true, void_id: vid, payment_id: Number(pay.id), status: 'معلق', needs_approval: true });
    return true;
  }
  if (p[1] && p[2] === 'payments' && p[3] && p[4] === 'void' && p[5] === 'decide' && method === 'POST') {
    if (!require('./moneydocs').allows(u, 'invoices', 'pay')) throw forbid('اعتماد إلغاء الدفعة اعتماد مالي — للمحاسب ومدير الحسابات والإدارة');
    migrateVoids();
    const no = decodeURIComponent(p[1]);
    const pay = db.prepare('SELECT * FROM invoice_payments WHERE id=? AND invoice_no=?').get(Number(p[3]), no);
    if (!pay) throw nf('الدفعة غير موجودة');
    const v = db.prepare("SELECT * FROM invoice_payment_voids WHERE payment_id=? AND invoice_no=? AND status='معلق' ORDER BY id DESC LIMIT 1").get(Number(pay.id), no);
    if (!v) throw nf('مفيش طلب إلغاء معلق على الدفعة دي');
    if (String(v.requested_by || '').toLowerCase() === String(u.username || '').toLowerCase()) throw forbid('الأربع عيون: اللي طلب الإلغاء مش هو اللي يعتمده');
    const b = await readBody(req);
    const action = String((b && b.action) || 'اعتماد').trim();
    if (['اعتماد', 'رفض'].indexOf(action) < 0) throw bad('القرار «اعتماد» أو «رفض»');
    const note = String((b && b.note) || '').slice(0, 300) || null;
    let out = null;
    D.tx(() => {
      db.prepare('UPDATE invoice_payment_voids SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?')
        .run(action === 'رفض' ? 'مرفوض' : 'معتمد', u.username, now(), note, v.id);
      if (action !== 'رفض') {
        if (String(pay.voided_at || '')) throw bad('الدفعة ملغية بالفعل');
        db.prepare('UPDATE invoice_payments SET voided_at=?, voided_by=?, void_reason=? WHERE id=?')
          .run(now(), u.username, String(v.reason || '').slice(0, 300), Number(pay.id));
        const left = outstandingOf(db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(no));
        db.prepare("UPDATE invoices SET status='صادرة' WHERE invoice_no=? AND status='مدفوعة'").run(no);
        // سطر سجل الحركة جوّه نفس المعاملة: لو مكاتبش، الإلغاء ما بيحصلش.
        db.prepare('INSERT INTO action_log (at,username,role,surface,action,entity,entity_id,item_code,before_json,after_json,detail,ok) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)')
          .run(now(), u.username, String((u && u.role) || ''), 'invoices', 'invoice_payment_void', 'invoice_payments', String(pay.id), no,
            JSON.stringify({ amount: N(pay.amount), received_by: pay.received_by || null, received_at: pay.at || null }),
            JSON.stringify({ voided_at: now(), voided_by: u.username, outstanding: left }),
            'سبب الإلغاء: ' + String(v.reason || '').slice(0, 200) + (note ? ' | ملاحظة الاعتماد: ' + note : ''));
        out = { voided_payment_id: Number(pay.id), amount: N(pay.amount), outstanding: left, void_id: v.id };
      }
      audit(u.username, action === 'رفض' ? 'invoice_payment_void_reject' : 'invoice_payment_void_approve', no, { payment_id: Number(pay.id), void_id: v.id, amount: N(pay.amount), note: note });
    }, 'immediate');
    send(res, 200, Object.assign({ ok: true, status: action === 'رفض' ? 'مرفوض' : 'معتمد', void_id: v.id }, out || {}));
    return true;
  }
  // بند إضافي / خصم على الفاتورة — طلب واعتماد وسجل
  if (p[1] === 'adjustments' && p[2] === 'pending' && method === 'GET') {
    if (!canSee(u)) throw forbid('تعديلات الفواتير للمحاسب والإدارة بس');
    send(res, 200, { rows: pendingAdjustments(), thresholds: adjThresholds(), can_approve: ADJ_APPROVERS.includes(String(u.role || '')) });
    return true;
  }
  if (p[1] && p[2] === 'adjustments') {
    const no = decodeURIComponent(p[1]);
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(no);
    if (!inv) throw nf('الفاتورة غير موجودة');
    if (method === 'GET' && !p[3]) {
      if (!canSee(u)) throw forbid('تعديلات الفواتير للمحاسب والإدارة بس');
      send(res, 200, { invoice_no: no, total: N(inv.total), thresholds: adjThresholds(), can_approve: ADJ_APPROVERS.includes(String(u.role || '')), rows: adjustmentsOf(no) });
      return true;
    }
    if (method === 'POST' && !p[3]) {
      // 2026-12-17 (قرار main): التشغيل بيفضل يقدّم الطلب، بس ميعتمدهوش وميتنفذش على إيده.
      if (!require('./moneydocs').allows(u, 'invoices', 'create')) throw forbid('طلب الخصم/البند الإضافي للمحاسب والإدارة والتشغيل بس');
      const b = await readBody(req);
      const kind = String((b && b.kind) || '').trim();
      if (ADJ_KINDS.indexOf(kind) < 0) throw bad('النوع لازم يكون «خصم» أو «بند إضافي»');
      const amount = r2(N(b && b.amount));
      if (!(amount > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
      const reason = String((b && b.reason) || '').trim();
      if (reason.length < 10) throw bad('مبرر مكتوب إلزامي (١٠ حروف على الأقل) — تعديل من غير سبب مرفوض');
      if (String(inv.status || '') === 'ملغية') throw bad('الفاتورة ملغية — مفيش تعديل عليها');
      if (kind === 'خصم' && amount > N(inv.total)) throw bad('الخصم أكبر من إجمالي الفاتورة (' + N(inv.total) + ' ' + (inv.currency || '') + ')');
      const canApply = require('./moneydocs').allows(u, 'invoices', 'adjust');
      const need = adjNeedsApproval(inv, amount) || !canApply;   // اللي مش مالي: طلبه دايماً معلق، حتى لو المبلغ تحت الحد
      let id = null, applied = null;
      D.tx(() => {
        const r = db.prepare('INSERT INTO invoice_adjustments(invoice_no,kind,amount,reason,status,needs_approval,requested_by,requested_at,is_test) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(no, kind, amount, reason.slice(0, 500), need ? 'معلق' : 'منفذ', need ? 1 : 0, u.username, now(), inv.is_test ? 1 : 0);
        id = Number(r.lastInsertRowid);
        audit(u.username, 'invoice_adjust_request', no, { adj_id: id, kind: kind, amount: amount, reason: reason.slice(0, 200), needs_approval: need });
        if (!need) applied = applyAdjustment(inv, db.prepare('SELECT * FROM invoice_adjustments WHERE id=?').get(id), u.username, 'منفذ');
      });
      send(res, 200, { ok: true, id: id, invoice_no: no, needs_approval: need, status: need ? 'معلق' : 'منفذ', applied: applied, total: applied ? applied.total : N(inv.total) });
      return true;
    }
    if (method === 'POST' && p[3] && p[4] === 'decide') {
      if (!require('./moneydocs').allows(u, 'invoices', 'adjust')) throw forbid('اعتماد تعديلات الفواتير اعتماد مالي — للمحاسب والإدارة');
      if (ADJ_APPROVERS.indexOf(String(u.role || '')) < 0) throw forbid('اعتماد الخصم/البند الإضافي اعتماد مالي — للمحاسب ومدير الحسابات والإدارة بس');
      const adj = db.prepare('SELECT * FROM invoice_adjustments WHERE id=? AND invoice_no=?').get(Number(p[3]), no);
      if (!adj) throw nf('التعديل غير موجود');
      if (String(adj.status) !== 'معلق') throw bad('التعديل ده مش معلق — حالته: ' + adj.status);
      if (String(adj.requested_by || '').toLowerCase() === String(u.username || '').toLowerCase()) throw forbid('الأربع عيون: اللي طلب التعديل مش هو اللي يعتمده');
      const b = await readBody(req);
      const action = String((b && b.action) || 'اعتماد').trim();
      if (['اعتماد', 'رفض'].indexOf(action) < 0) throw bad('القرار «اعتماد» أو «رفض»');
      const note = String((b && b.note) || '').slice(0, 300) || null;
      let applied = null;
      D.tx(() => {
        db.prepare('UPDATE invoice_adjustments SET decided_by=?, decided_at=?, decision_note=? WHERE id=?').run(u.username, now(), note, adj.id);
        if (action === 'رفض') {
          db.prepare('UPDATE invoice_adjustments SET status=? WHERE id=?').run('مرفوض', adj.id);
          audit(u.username, 'invoice_adjust_reject', no, { adj_id: adj.id, kind: adj.kind, amount: N(adj.amount), note: note });
        } else {
          applied = applyAdjustment(inv, adj, u.username, 'معتمد');
          audit(u.username, 'invoice_adjust_approve', no, { adj_id: adj.id, kind: adj.kind, amount: N(adj.amount), note: note, total: applied.total });
        }
      });
      send(res, 200, { ok: true, id: adj.id, status: action === 'رفض' ? 'مرفوض' : 'معتمد', applied: applied, total: applied ? applied.total : N(inv.total) });
      return true;
    }
  }
  if (p[1] && !p[2] && method === 'GET') {
    if (!canSee(u)) throw forbid('الفواتير للمحاسب والإدارة والتشغيل بس');
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(decodeURIComponent(p[1]));
    if (!inv) throw nf('الفاتورة غير موجودة');
    send(res, 200, Object.assign({}, inv, {
      lines: db.prepare('SELECT * FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(inv.invoice_no),
      adjustments: adjustmentsOf(inv.invoice_no),   // 2026-12-17: الخصم/البند الإضافي سجل على الفاتورة
      payments: db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=? ORDER BY id').all(inv.invoice_no),
      paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv), credit: creditCheck(inv.party_code, 0)
    }));
    return true;
  }
  // سقف الائتمان
  if (p[1] === 'limits') {
    if (!canSee(u)) throw forbid('سقوف الائتمان للمحاسب والإدارة بس');
    if (method === 'GET') {
      send(res, 200, db.prepare('SELECT * FROM client_credit_limits ORDER BY party_code').all().map((l) => Object.assign({}, l, { outstanding: partyOutstanding(l.party_code) })));
      return true;
    }
    if (method === 'POST') {
      if (!['admin', 'executive', 'acc_mgr', 'accountant'].includes(u.role)) throw forbid('تحديد سقف الائتمان للمحاسب والإدارة بس');
      const b = await readBody(req);
      const code = String((b && b.party_code) || '').trim();
      const amt = r2(N(b && b.limit_amount));
      if (!code) throw bad('party_code مطلوب');
      if (!(amt >= 0)) throw bad('سقف غير صالح');
      db.prepare(`INSERT INTO client_credit_limits(party_code,limit_amount,currency,note,active,set_by,set_at) VALUES(?,?,?,?,1,?,?)
        ON CONFLICT(party_code) DO UPDATE SET limit_amount=excluded.limit_amount,currency=excluded.currency,note=excluded.note,active=1,set_by=excluded.set_by,set_at=excluded.set_at`)
        .run(code, amt, String((b && b.currency) || 'جنيه'), String((b && b.note) || '').slice(0, 200) || null, u.username, now());
      audit(u.username, 'credit_limit_set', code, { limit: amt });
      send(res, 200, { ok: true, party_code: code, limit: amt, outstanding: partyOutstanding(code) });
      return true;
    }
  }
  if (p[1] === 'eta' && p[2] === 'status' && method === 'GET') {
    if (!canSee(u)) throw forbid('حالة الفاتورة الإلكترونية للإدارة بس');
    const s = settings();
    send(res, 200, {
      mode: s.ETA_MODE || 'sandbox',
      client_id_present: !!(s.ETA_CLIENT_ID && String(s.ETA_CLIENT_ID).trim()),
      client_secret_present: !!(s.ETA_CLIENT_SECRET && String(s.ETA_CLIENT_SECRET).trim()),
      signing_enabled: s.ETA_SIGNING_ENABLED === true,
      submissions: db.prepare('SELECT eta_status, COUNT(*) n FROM invoices GROUP BY eta_status').all(),
      note: 'مفيش أي إرسال للمصلحة من النسخة دي — الإرسال مقفول على ETA_MODE=live + مفاتيح موجودة، ومحدش بينداه.'
    });
    return true;
  }
  return false;
}

module.exports = { route, createFromOp, creditCheck, paidOf, outstandingOf, CREDIT_WARN };
