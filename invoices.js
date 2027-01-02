'use strict';
// invoices.js — الفواتير والتحصيل وسقف الائتمان (نسخة أولى — تيست فقط).
// ملف مستقل: جداوله الخاصة، ولا يكتب في أي جدول آخر غير audit (سطر تدقيق).
// التربيط: server.js ← /api/invoices/* .
// بند 465 (2026-12-18): تجهيز كامل على وضع sandbox/dry-run — eta-invoice-service.js متربط فعليًا في مسار إصدار الفاتورة،
// خلف إعداد eta_enabled (مقفول افتراضيًا false). طول ما eta_enabled=true، كل فاتورة بتتبنى وتتسجل في audit (eta_dry_run)
// من غير أي إرسال فعلي. الإرسال الحي للمصلحة محتاج 3 أقفال مع بعض (eta_enabled + ETA_MODE=live + ETA_LIVE_SEND_CONFIRMED=true
// + ETA_DRY_RUN=false) — وممنوع يتفعلوا قبل ما محمد يقول.

const path = require('node:path');
// 2026-12-17 (بند ٣): اتصال واحد للتطبيق كله. قبل ذلك كان هذا الملف يفتح اتصال SQLite آخر على نفس الملف،
// وكل كتابة فلوس كانت بتتم جوّه D.tx على الاتصال التاني — فالـROLLBACK ما كانش بيرجّعها.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const D = require('./db');
const RD = require('./ratedefaults');   // نسبة الضريبة الافتراضية — مفيش ٠٫١٤ مكتوب هنا
const db = D.db;   // الـPRAGMA (WAL / foreign_keys / busy_timeout) بيتظبط في db.js بنفس القيم.
const ETA = require('./eta-invoice-service');   // بند 465: موديول نقي مستقل — إعدادات ETA_* كلها بتتقرا من settings.js، مفيش أي مفتاح مكتوب هنا
// بند 465: تسجيل أسماء أسرار ETA في خزنة secrets.js (اسم وتصنيف بس — مفيش قيمة) عشان تظهر جاهزة في شاشة المالك
// الحالية لخزنة الأسرار (secretsui.js، مش بتتعدّل هنا) أول ما المفاتيح الحقيقية توصل، من غير أي تعديل كود.
try { const SEC = require('./secrets'); SEC.register('ETA_CLIENT_ID', { cls: 'داخلي', note: 'بند 465 — عميل OAuth لإرسال الفاتورة الإلكترونية (ETA)، وضع sandbox لحد ما توصل' }); SEC.register('ETA_CLIENT_SECRET', { cls: 'سري', note: 'بند 465 — سر OAuth لإرسال الفاتورة الإلكترونية (ETA)، وضع sandbox لحد ما توصل' }); } catch (e) { require('./procsafe').note('invoices', e, { where: 'invoices.js' }); }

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
  is_test INTEGER DEFAULT 0,   -- ٢٨ ديسمبر ٢٠٢٦ (أمر مين): زي schema.sql — الإدراج اللي مابيسّمش العمود مايتحسبش تجربة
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
  received_by TEXT,
  -- ١ يناير ٢٠٢٧: كود قيد التحصيل في دفتر اليومية — من غيره الإلغاء ما كانش يعرف يلغي القيد
  ledger_code TEXT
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
function ensureClientCredits() {
  // التعريف الوحيد لجدول client_credits — credits.js بينده الدالة دي بدل ما يعرّف جدول تاني.
  db.exec(`
-- 2026-12-18 (بند ١٨٩ — قرار محمد): رصيد دائن للعميل. الزيادة أقل من ٥٠٠٠ تفضل رصيد
-- يتخصم آليًا من أول فاتورة جديدة؛ ٥٠٠٠ وأكتر بتتحول لرد بقيد عكسي (بيتعلّم «رد مطلوب»).
CREATE TABLE IF NOT EXISTS client_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'جنيه',
  amount REAL NOT NULL,
  remaining REAL NOT NULL,
  refund_state TEXT DEFAULT 'رصيد',
  source TEXT,
  source_ref TEXT,
  at TEXT,
  created_by TEXT,
  note TEXT,
  -- أعمدة المخطط القديم (credits.js، ٧ ديسمبر) — بتفضل موجودة عشان الكتابة القديمة تفضل شغالة.
  -- شيلها بند مستقل بعد ما كل الكتابة تبقى على المخطط الجديد.
  created_at TEXT,
  cur TEXT,
  bol_id INTEGER,
  bol_no TEXT,
  ref TEXT
);
CREATE INDEX IF NOT EXISTS client_credits_party ON client_credits(party_code, currency);
`);
}
ensureClientCredits();

// migration: عمود نوع الخدمة (الجدول ممكن يكون موجود من نسخة أقدم)
try {
  const _cols = db.prepare("PRAGMA table_info(invoices)").all().map((c) => c.name);
  if (!_cols.includes('service_code')) db.exec('ALTER TABLE invoices ADD COLUMN service_code TEXT');
  if (!_cols.includes('vat_base')) db.exec('ALTER TABLE invoices ADD COLUMN vat_base TEXT');
  // بند 465 (فاتورة إلكترونية ETA — وضع sandbox/dry-run): أعمدة تتبّع بس، مفيش تعديل على eta_status الموجود أصلاً
  if (!_cols.includes('eta_submission_id')) db.exec('ALTER TABLE invoices ADD COLUMN eta_submission_id TEXT');
  if (!_cols.includes('eta_document_hash')) db.exec('ALTER TABLE invoices ADD COLUMN eta_document_hash TEXT');
  if (!_cols.includes('eta_dry_run_at')) db.exec('ALTER TABLE invoices ADD COLUMN eta_dry_run_at TEXT');
  // EXPENSES-ON-INVOICE (قرار محمد 285218500): بصمة الفاتورة — بتتغيّر لما يتغيّر أي محتوى فيها (منها علامة «في انتظار تأكيد المبلغ»)
  if (!_cols.includes('fingerprint')) db.exec('ALTER TABLE invoices ADD COLUMN fingerprint TEXT');
} catch (e) { console.error('invoices migrate:', e.message); }
// EXPENSES-ON-INVOICE: عمود تأكيد المبلغ على مصاريف الطلب (قرار محمد 285218500) — الجداول القديمة بتاخده هنا
try {
  const _ec = db.prepare('PRAGMA table_info(request_expenses)').all().map((c) => c.name);
  if (_ec.length) {
    if (!_ec.includes('confirmed')) db.exec('ALTER TABLE request_expenses ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0');
    if (!_ec.includes('confirmed_at')) db.exec('ALTER TABLE request_expenses ADD COLUMN confirmed_at TEXT');
    if (!_ec.includes('confirmed_by')) db.exec('ALTER TABLE request_expenses ADD COLUMN confirmed_by TEXT');
  }
} catch (e) { console.error('invoices migrate request_expenses:', e.message); }

const CREDIT_WARN = 0.7;

// 2026-12-12 (قرار محمد): الوعاء يُحدَّد بنوع الخدمة، لا إعداد واحد للكل.
// settings.vat_base_by_service = { "<service_code>": "total" | "commission" | "exempt" }
// لا قيمة افتراضية: النوع غير المحدد → ضريبة صفر + «وعاء الضريبة غير محدد».
function vatBaseFor(serviceCode) {
  let map = setting('vat_base_by_service');
  for (let i = 0; i < 3 && typeof map === 'string'; i++) { try { map = JSON.parse(map); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:149' }); map = null; break; } }
  // 2026-12-16 (قرار محمد): أي نوع خدمة ليس في الماب يأخذ total افتراضيًا، والاستثناء الوحيد هو exempt صريح.
  if (!map || typeof map !== 'object') return { set: true, base: 'total', defaulted: 'no_map' };
  const has = Object.prototype.hasOwnProperty.call(map, serviceCode);
  const v = has ? String(map[serviceCode] || '').trim().toLowerCase() : '';
  if (v === 'exempt') return { set: true, base: 'exempt' };
  if (v === 'commission') return { set: true, base: 'commission' };
  if (v === 'total') return { set: true, base: 'total' };
  return { set: true, base: 'total', defaulted: has ? 'invalid_value' : 'missing_key', invalid: has ? v : null };
}   // نفس نسبة credit_warn الموجودة في الإعدادات

function settings() { try { return D.getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:160' }); return {}; } }
function setting(k) { const s = settings(); return s[k] == null ? null : s[k]; }

// 2026-12-25 (بند VAT-PER-BOL-QUESTION · VAT-NO-HIDDEN-ANYWHERE — قرار محمد: «مانقدر نفتحه ونلغيه على أي طلب»):
// الضريبة على الفاتورة بتتبع **سويتش البوليصة نفسها** (operations.c_vat) مش الإعداد العام؛
// والإعداد العام settings.vat_registered افتراضي بس لما البوليصة لسه مااختارتش. مصدر واحد: vatguard.js.
// ممنوع إجمالي فيه ضريبة وسطر الضريبة مش موجود — الفحص في assertTotal قبل أي كتابة.
function vatOf(o, vb, subtotal) {
  const VG = require('./vatguard');
  const rate = _vatRateOrRefuse(o);
  if (!vb || !vb.set || vb.base === 'exempt') return { amount: 0, applies: false, rate, why: 'exempt_or_unset' };
  const applies = VG.vatApplies(o);
  if (!applies) return { amount: 0, applies: false, rate, why: 'bol_off' };
  const baseAmount = vb.base === 'total' ? subtotal : N(o.commission_amt);
  return { amount: r2(baseAmount * rate), applies: true, rate, why: 'bol_on' };
}

function nextNo(prefix, scope) {
  // 2026-12-17 (ملاحظة #٧): الرقم يُخصص في جملة واحدة ذرية — لا قراءة-ثم-كتابة ولا رقم يُحرق.
  const n = require('./moneyatomic').nextCounter(db, scope);
  return prefix + String(n).padStart(6, '0');
}

function audit(user, action, code, detail) {
  // 2026-12-17 (ملاحظة #٦): التدقيق جزء من العملية المالية. لو فشل، الكتابة ما تتمش (كان بيبلع الخطأ ويكمّل).
  db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
    .run(now(), user || 'system', action, 'invoices', code, JSON.stringify(detail || {}), null);
}

// ========================================================================
// بند 465 — الفاتورة الإلكترونية (ETA): تجهيز كامل على وضع Sandbox/dry-run.
// ممنوع أي إرسال حقيقي للمصلحة قبل ما محمد يقول (راجع eta-invoice-service.js لتفاصيل off/sandbox/live).
//
// القفل متعدد الطبقات (دفاع في العمق — ولا طبقة فيهم بتثق في التانية):
//   1) eta_enabled (إعداد، مقفول افتراضيًا false): المفتاح الرئيسي. لو false: ولا بناء ولا تسجيل، مفيش أي أثر خالص.
//   2) ETA_DRY_RUN (إعداد، افتراضيًا true إلا لو اتسجل false صراحة): طول ما true، أي استدعاء بيتحول لوضع sandbox
//      إجباريًا (بناء + تحقق من غير شبكة) مهما كانت قيمة ETA_MODE المسجّلة.
//   3) ETA_LIVE_SEND_CONFIRMED (إعداد، مقفول افتراضيًا false، للمالك وحده): لازم يتفعّل صراحة هو كمان، بالإضافة
//      لـ ETA_MODE=live و ETA_DRY_RUN=false، قبل ما أي طلب فعلي يوصل لباب eta-invoice-service.js الحي.
// الثلاثة كلهم لازم يتظبطوا صراحة عشان أي إرسال حقيقي يحصل — غياب واحد منهم كافي إنه يرجع الوضع sandbox تلقائيًا.
// ========================================================================
function etaSettings(s) {
  const raw = s || settings();
  return {
    eta_enabled: raw.eta_enabled === true,
    mode: String(raw.ETA_MODE || 'off').toLowerCase(),
    dryRun: raw.ETA_DRY_RUN !== false,            // الافتراضي dry-run=true؛ لازم false صريحة عشان يتعطّل
    liveConfirmed: raw.ETA_LIVE_SEND_CONFIRMED === true,
  };
}

// نوع المشتري لـ ETA: B شركة/مقاول، P فرد. من parties.tax_class لو موجود، وإلا B افتراضيًا (زي buildInvoice الأصلي).
function etaBuyerFromParty(party, inv) {
  const taxClass = String((party && party.tax_class) || '').trim();
  const type = taxClass === 'فرد' ? 'P' : 'B';
  const id = party && party.tax_no ? String(party.tax_no) : undefined;
  return { type, id, name: (party && party.name) || inv.party_name || undefined };
}

// توزيع الضريبة على البنود حسب وعاء الفاتورة (vat_base) المحفوظ وقت الإصدار — نفس منطق الطباعة بالظبط،
// عشان مجموع ضريبة مستند ETA يطابق invoices.vat_amount دايمًا (تحقق ذاتي في trace-465).
function etaLinesFromInvoiceLines(lines, inv) {
  const base = String(inv.vat_base || '').trim().toLowerCase();
  const rate = N(inv.vat_rate);
  const item = (l, amount, taxed) => {
    const hasQty = l.qty != null && N(l.qty) > 0;
    return {
      description: String(l.description || '').slice(0, 500),
      itemType: 'EGS',   // خدمة (نقل بري) — مفيش كتالوج أصناف منفصل في النظام حاليًا
      itemCode: 'DZL-' + String(inv.service_code || 'FRT').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20) || 'DZL-FRT',
      unitType: 'EA',
      quantity: hasQty ? N(l.qty) : 1,
      unitPrice: hasQty ? N(l.unit_price) : N(amount),
      taxRate: taxed ? rate : 0,
      taxType: 'T1',
    };
  };
  const out = [];
  for (const l of (lines || [])) {
    const _cp = N(l.commission_part);   // جزء العمولة المندمج في سطر النقل
    if (base === 'commission' && _cp > 0 && Math.abs(_cp - N(l.line_total)) > 0.005) {
      // بندين بنفس الوصف: جزء العمولة (عليه ضريبة) + الباقي (بلا ضريبة) — المجموع والضريبة زي قبل التعديل بالقرش
      out.push(item(Object.assign({}, l, { qty: null }), r2(N(l.line_total) - _cp), false));
      out.push(item(Object.assign({}, l, { qty: null }), _cp, true));
      continue;
    }
    const isCommissionLine = base === 'commission' && (_cp > 0 || /عمولة ديزل/.test(String(l.description || '')));
    out.push(item(l, N(l.line_total), base === 'total' || isCommissionLine));
  }
  return out;
}

function buildEtaDocument(inv, lines, party, s) {
  const seller = {
    trn: s.ETA_SELLER_TRN || '',
    name: s.ETA_SELLER_NAME || s.company_name || '',
    branchId: s.ETA_SELLER_BRANCH_ID || '0',
    activityCode: s.ETA_ACTIVITY_CODE || '',
    address: (s.ETA_SELLER_ADDRESS && typeof s.ETA_SELLER_ADDRESS === 'object') ? s.ETA_SELLER_ADDRESS : {},
  };
  return ETA.buildInvoice({
    internalId: inv.invoice_no,
    issuedAt: inv.issue_date,
    seller,
    buyer: etaBuyerFromParty(party, inv),
    lines: etaLinesFromInvoiceLines(lines, inv),
    currency: inv.currency || 'EGP',
  });
}

// بند 465: نداء مرّة واحدة بعد ما الفاتورة تتسجل (D.tx خلصت) — غير متزامن ومتسامح مع الفشل (best-effort):
// أي خطأ هنا (مفتاح ناقص، بيانات بائع ناقصة...) يتسجل في audit ومايوقفش ولا يرجّع إصدار الفاتورة نفسها.
async function etaProcessInvoice(invNo) {
  const es = etaSettings();
  if (!es.eta_enabled) return { skipped: true, reason: 'eta_enabled=false' };   // القفل الرئيسي: مقفول = مفيش أي أثر خالص
  try {
    const s = settings();
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(invNo);
    if (!inv) return { skipped: true, reason: 'invoice_not_found' };
    if (String(inv.status || '') === 'ملغاة') return { skipped: true, reason: 'invoice_cancelled' };   // دفاعي: فاتورة ملغاة ما تتبعتش
    const lines = db.prepare('SELECT * FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(invNo);
    const party = inv.party_code ? db.prepare('SELECT * FROM parties WHERE code=?').get(inv.party_code) : null;

    const wantsLive = es.mode === 'live';
    const canGoLive = wantsLive && es.liveConfirmed && !es.dryRun;   // الطبقات التلاتة لازم تتظبط مع بعض — غياب واحدة = sandbox
    const effectiveMode = canGoLive ? 'live' : 'sandbox';   // dry-run = sandbox دايمًا: بناء + تحقق من غير شبكة (مضمون في الموديول نفسه)

    const document = buildEtaDocument(inv, lines, party, s);
    const service = ETA.createService(Object.assign({}, s, { ETA_MODE: effectiveMode }), {
      log: (ev, data) => audit('system', ev, invNo, data),
    });
    const result = await service.submit(document);
    const status = canGoLive ? 'submitted' : 'dry_run';
    const submissionId = result.submissionId || (result.acceptedDocuments && result.acceptedDocuments[0] && result.acceptedDocuments[0].uuid) || null;
    db.prepare('UPDATE invoices SET eta_status=?, eta_submission_id=?, eta_document_hash=?, eta_dry_run_at=? WHERE invoice_no=?')
      .run(status, submissionId, result.documentHash || null, canGoLive ? null : now(), invNo);
    audit('system', canGoLive ? 'eta_submit' : 'eta_dry_run', invNo, {
      mode: effectiveMode,
      live_gate: { wantsLive, dryRun: es.dryRun, liveConfirmed: es.liveConfirmed, canGoLive },
      result,
      document_preview: { internalId: document.internalId, totalAmount: document.totalAmount, taxTotals: document.taxTotals, lines: document.invoiceLines.length },
    });
    return Object.assign({ dryRun: !canGoLive }, result);
  } catch (err) {
    try { audit('system', 'eta_error', invNo, { message: (err && err.message) || String(err), code: (err && err.code) || null }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'invoices.js:304' });}
    return { error: true, message: (err && err.message) || String(err) };
  }
}

// نسبة الإداري الفعلية للنقلة: نسبة النقلة الخاصة لو موجودة، وإلا الافتراضي من pricelayer.
// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد): نسبة الضريبة من الإعدادات بس، والناقص = رفض صريح.
//   النداء الصريح على النقلة (c_vat_rate) بيكسب زي ما هو.
function _vatRateOrRefuse(o) {
  if (o && o.c_vat_rate != null && o.c_vat_rate !== '') return N(o.c_vat_rate);
  const raw = setting('vat_rate');
  const n = N(raw);
  if (raw == null || String(raw).trim() === '' || !Number.isFinite(n) || n <= 0 || n > 1) {
    // MONEY-KEY: ده نص رسالة للمستخدم، مش قراءة مفتاح — القراءة من setting('vat_rate') فوق.
    const e = new Error('نسبة الضريبة مش مسجّلة في الإعدادات — سجّل نسبة الضريبة (٠٫١٤ = ١٤٪) الأول');
    e.code = 'VAT_RATE_NOT_SET'; e.key = 'vat_rate'; throw e;
  }
  return n;
}
// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: مفيش مسارين): النسخة المحلية من قاعدة الإداري اتشالت.
//   كانت نسخة طبق الأصل من adminfee.rateFor — نفس tripsplit.resolve ونفس الـfallback.
//   دلوقتي نداء واحد، والتدقيق بقى جوه adminfee (البيت الواحد).
function adminRateFor(opCode) { return require('./adminfee').rateFor(opCode); }

// ---------- قراءة النقلة المحسوبة ----------
// ٢٨ ديسمبر ٢٠٢٦: عمود is_test مخزّن نص («0.0» / «1») في بعض الصفوف — و«0.0» نص حقيقي في JS،
// فـ`o.is_test ? 1 : 0` كان بيوسم فاتورة نقلة عادية is_test=1، فتختفي من الدفتر والتقارير.
function _isTestOp(o) { const v = o && o.is_test; return (v === 1 || v === true || String(v == null ? '' : v).trim() === '1') ? 1 : 0; }

function computedOp(opCode) {
  try {
    const c = require('./compute').computeAll();
    return (c && c.maps && c.maps.ops && c.maps.ops.get(opCode)) || null;
  } catch (e) {
    // 2026-12-25 (COMPUTED-OP-404): كان بيرجّع null، فالمستدعين بيحوّلوه ٤٠٤ «النقلة غير موجودة أو غير محسوبة»
    // — رسالة مضلِّلة: المشكلة في الحساب مش في وجود النقلة، واللي بيقراها يدوّر على نقلة مش موجودة.
    // ٤٠٩ صريحة بتقول السبب الحقيقي، و«مش موجودة» تفضل ٤٠٤ من الفرع التاني (رجوع null من الخريطة).
    // ٢٨ ديسمبر ٢٠٢٦: الرسالة بتحمل السبب الحقيقي اللي جاي من الحساب (كان بيختفي في نص عام،
    // واللي بيقرا الرسالة كان بيدوّر في المكان الغلط). السبب الأصلي بيظهر بالنص.
    const x = new Error('تعذّر حساب النقلة ' + String(opCode || '') + ' — ' + String((e && e.message) || e || 'خطأ غير معروف') + ' (المشكلة في الحساب مش في وجود النقلة. جرّب تاني، ولو استمر كلّم الدعم.)');
    x.status = 409; x.code = 'OP_COMPUTE_FAILED'; x.cause = String((e && e.message) || e);
    throw x;
  }
}

// بنود الفاتورة من حقول النقلة المحسوبة. أي فرق بين مجموع البنود والإجمالي بيتحوّل لبند واحد صريح.
// DWELL-FEE-NOT-INVOICED (٢٥ ديسمبر ٢٠٢٦ — قرار محمد عبر main): العطلة في الفاتورة من مصدر واحد.
//   (١) سطر «عطلة» القديم (c_det = أيام × سعر اليوم المكتوب بإيد) اتشال من الفاتورة — كان بيتحسب مرتين.
//   (٢) الجديد من عطلة السواق (dwell: بلوكات من علامات المراحل)، ورا مفتاح dwell_fee_invoice:
//       مقفول (الافتراضي) = صفر سطور عطلة في الفاتورة · مفتوح = سطر واحد بس.
//   (٣) التحويل أيام: أيام = ceil(إجمالي ساعات البلوكات ÷ ٢٤)، بسعر يوم العقد (c_det_rate ← intl_rates ← det_rate_amount).
function dwellInvoiceOn() {
  try {
    const v = String((D.getSettings() || {}).dwell_fee_invoice == null ? 'off' : (D.getSettings() || {}).dwell_fee_invoice).trim().toLowerCase();
    return v === 'on' || v === 'true' || v === '1' || v === 'yes';
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:358' }); return false; }
}
function dwellDayRateOf(o, raw) {
  const nn = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
  let r = nn(o && o.c_det_rate) || nn(raw && raw.c_det_rate);
  if (!(r > 0)) {   // النقل الدولي: سعر يوم العطلة من جدول الأسعار الدولية
    try {
      const cur = String((o && o.c_cur) || 'جنيه');
      const ir = D.db.prepare('SELECT detention_per_day_amount AS a FROM intl_rates WHERE COALESCE(detention_per_day_amount,0) > 0 AND (detention_per_day_currency IS NULL OR detention_per_day_currency=? OR detention_per_day_currency=\'\') LIMIT 1').get(cur);
      r = nn(ir && ir.a);
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:368' }); r = 0; }
  }
  if (!(r > 0)) { try { r = nn((D.getSettings() || {}).det_rate_amount); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:370' }); r = 0; } }
  return r;
}
// سطر عطلة واحد (أو مفيش) — من dwell.invoiceLines: بياخد ساعات البلوكات المشحونة لكل جهة
// نظام العطلة اللي النقلة بتتحاسب بيه — مثبّت على النقلة وقت الإنشاء (dwell_system)، والافتراضي للقديم c_det
function dwellSystemOf(o, raw) {
  const v = String((o && o.dwell_system) || (raw && raw.dwell_system) || '').trim();
  return v === 'dwell_fee' ? 'dwell_fee' : 'c_det';
}
function dwellInvoiceLine(o) {
  if (!dwellInvoiceOn()) return null;
  if (dwellSystemOf(o) !== 'dwell_fee') return null;   // النقلة دي على النظام القديم (c_det) — مفيش سطر جديد
  let raw = null; try { raw = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(o && o.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:382' }); raw = null; }
  if (!raw) return null;
  // (أ) العطلة القديمة (c_det) اللي اتخصمت قبل كده ماتتخصمش تاني كعطلة جديدة — قرار عمل مشي، ومسجّل.
  if (N(raw.c_det) > 0 || N(raw.det_hours_c_amt) > 0) {
    try { D.audit('system', 'dwell_line_skipped_legacy', 'operations', String(raw.code || (o && o.code) || ''), { c_det: raw.c_det || null, det_hours_c_amt: raw.det_hours_c_amt || null }); } catch (e) { require('./procsafe').note('invoices', e, { where: 'invoices.js' }); }
    return null;
  }
  // (ب) 2026-12-25 (قرار محمد ٣:١٧م): مبلغ العطلة مايدخلش الفاتورة غير بعد اعتماد الأدمن للمبلغ.
  //     وفشل الحساب (استثناء) مايسقّطش السطر في السكوت — الفاتورة تمنع بسببه (DWELL-LINE-UNAVAILABLE).
  let fl = null;
  try { fl = require('./dwell').feeInvoiceLine(raw); }
  catch (e) {
    const _msg = 'سطر العطلة على النقلة ' + String((o && o.code) || '') + ' ما اتحسبش (فشل حساب العطلة: ' + String((e && e.message) || e).slice(0, 120) + ') — الفاتورة مش بتطلع بمبلغ أقل من المستحق';
    const _err = new Error(_msg); _err.status = 400; _err.code = 'DWELL_LINE_UNAVAILABLE';
    throw _err;
  }
  if (!fl) return null;
  return { description: fl.description, qty: fl.qty, unit: fl.unit, unit_price: fl.unit_price, line_total: r2(fl.line_total) };
}

// EXPENSES-ON-INVOICE — قرار محمد ٢٨ ديسمبر ٢٠٢٦ (285218500):
// «مصاريف على العميل» بتدخل الفاتورة سطر لكل نوع، جوّه الوعاء الضريبي زي باقي سطور العميل،
// وعلامة «في انتظار تأكيد المبلغ» طول ما المبلغ مش متأكد. اللي «على الشركة» مش على فاتورة العميل.
// الإداري والعمولة مش بيتحسبوا عليها — أساسهم سعر العميل المتفق، مش المصاريف.
const EXPENSE_PENDING_NOTE = 'في انتظار تأكيد المبلغ';

// ١ يناير ٢٠٢٧: وصف إنجليزي لسطر المصروف — الفاتورة لازم تطلع كاملة بالإنجليزي (كانت description_en: null).
const EXPENSE_PENDING_NOTE_EN = 'amount pending confirmation';
const EXPENSE_KIND_EN = { 'مصاريف تحميل': 'Loading fees', 'مصاريف تفريغ': 'Unloading fees', 'عطلة تحميل': 'Loading detention',
  'عطلة تفريغ': 'Unloading detention', 'رسوم طريق': 'Road tolls', 'بوليصة ورقية': 'Paper waybill', 'نقل داخلي': 'Internal transfer',
  'مصاريف أخرى': 'Other expenses', 'أخرى': 'Other expenses' };
function expenseKindEn(kind) { const k = String(kind || '').trim(); return EXPENSE_KIND_EN[k] || 'Customer expense'; }function customerExpenses(o) {
  try {
    const offer = o && (o.offer || o.offer_code);
    if (!offer) return [];
    return db.prepare('SELECT id, kind, bearer, amount, confirmed FROM request_expenses WHERE offer_code=? ORDER BY id').all(offer)
      .filter((r) => String(r.bearer || '').trim().toLowerCase() === 'customer');
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:413' }); return []; }
}
// بصمة الفاتورة: sha256 على المحتوى اللي العميل بيشوفه (رقم · قبل الضريبة · ضريبة · إجمالي · السطور)
function invoiceFingerprint(invoiceNo) {
  const crypto = require('crypto');
  const inv = db.prepare('SELECT invoice_no, subtotal, vat_amount, total FROM invoices WHERE invoice_no=?').get(invoiceNo);
  if (!inv) return null;
  const lines = db.prepare('SELECT description, line_total FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(invoiceNo);
  const canon = JSON.stringify([inv.invoice_no, r2(N(inv.subtotal)), r2(N(inv.vat_amount)), r2(N(inv.total)), lines.map((l) => [String(l.description), r2(N(l.line_total))])]);
  return crypto.createHash('sha256').update(canon, 'utf8').digest('hex').slice(0, 32);
}
// تأكيد مبلغ مصروف: العلامة تتشال من سطر الفاتورة القائمة، والبصمة تتغيّر.
function confirmExpense(id, by) {
  const row = (() => { try { return db.prepare('SELECT * FROM request_expenses WHERE id=?').get(id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:426' }); return null; } })();
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'مصروف رقم ' + id + ' مش موجود' };
  try {
    db.prepare('UPDATE request_expenses SET confirmed=1, confirmed_at=?, confirmed_by=? WHERE id=?').run(new Date().toISOString(), by || null, id);
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'invoices.js:430' });
    return { ok: false, code: 'CONFIRM_FAILED', message: 'تعذّر تأكيد المصروف: ' + String((e && e.message) || e) };
  }
  const touched = [];
  try {
    const invs = db.prepare('SELECT i.invoice_no FROM invoices i JOIN operations op ON op.code=i.op_code WHERE op.offer=?').all(row.offer_code);
    for (const iv of invs) {
      const ls = db.prepare('SELECT id, description FROM invoice_lines WHERE invoice_no=?').all(iv.invoice_no);
      for (const l of ls) {
        if (String(l.description).indexOf(EXPENSE_PENDING_NOTE) >= 0 && String(l.description).indexOf(String(row.kind || '')) === 0) {
          db.prepare('UPDATE invoice_lines SET description=? WHERE id=?').run(String(row.kind), l.id);
        }
      }
      db.prepare('UPDATE invoices SET fingerprint=? WHERE invoice_no=?').run(invoiceFingerprint(iv.invoice_no), iv.invoice_no);
      touched.push(iv.invoice_no);
    }
  } catch (e) { console.error('confirmExpense:', e.message); }
  // SILENT-CATCH-MONEY: فشل إبطال الكاش بعد تأكيد مصروف/تحصيل معناه أرقام قديمة في كل الشاشات.
  try { D.bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:448' }); try { require('./auditfail').write({ action: 'invoices_bump_failed', entity: 'invoices' }, e); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'invoices.js:448' });} }
  return { ok: true, id, invoices: touched };
}
// ٢٨ ديسمبر ٢٠٢٦ (توصيل من وكيل الواجهة): `partyclass.moneyBlock(party)` بترجّع ممنوع لأي طرف تصنيفه unknown.
// التوصيل هنا في مسارات الفلوس: إصدار الفاتورة والديبوزيت. الموديول مش موجود على الفرع ده لحد دلوقتي،
// فبننده عليه لو موجود (lazy) وبيرجع ممنوع ⇒ بنرفض العملية بكوده. لو الموديول مش موجود ⇒ مفيش منع (زي الأول).
function partyMoneyBlock(partyCode) {
  const party = (() => { try { return db.prepare('SELECT * FROM parties WHERE code=?').get(String(partyCode || '')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:455' }); return null; } })() || { code: String(partyCode || '') };
  // ١) موديول الواجهة هو المرجع لو موجود
  try {
    const pc = require('./partyclass');
    if (pc && typeof pc.moneyBlock === 'function') {
      const r = pc.moneyBlock(party) || null;
      if (r && (r.blocked === true || r.block === true || r.ok === false || r.code)) return r;
      return null;
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:464' }); /* الموديول مش موجود على الفرع ده — بنمشي على نفس القاعدة محليًا */ }
  // ٢) نفس القاعدة محليًا لحد ما الموديول ينزل: تصنيف فاضي/unknown ⇒ ممنوع أي حركة فلوس
  const c = String(party.client_class || '').trim().toLowerCase();
  if (!c || c === 'unknown' || c === 'غير معروف') return { blocked: true, code: 'PARTY_CLASS_UNKNOWN', message: 'تصنيف الطرف «' + (party.code || partyCode || '') + '» غير معروف — ممنوع أي حركة فلوس عليه' };
  return null;
}
function assertMoneyAllowed(partyCode) {
  const b = partyMoneyBlock(partyCode);
  if (!b) return;
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد، عبر main ٣:٥٦م): بوابة تصنيف الطرف **للتسجيل الجديد بس**.
  // عميل موجود تصنيفه مش معروف مايتقفلش فلوسه — بنسجل تحذير ونكمّل. الفحص الحقيقي على الإنشاء في partyclass.checkCreate.
  const code = b.code || 'PARTY_CLASS_UNKNOWN';
  try { require('./db').audit('system', 'party_class_warn', 'parties', String(partyCode || ''), { code, note: b.message || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'invoices.js:476' }); }
}
function linesFor(o) {
  const cur = o.c_cur || 'جنيه';
  const qty = o._qc != null ? o._qc : (o.qty_plan != null ? +o.qty_plan : null);
  const unit = (/طن/.test(String(o.c_calc || o.calc || ''))) ? 'طن' : 'نقلة';   // EX-100: الوحدة من طريقة الحساب الفعلية (c_calc فاضي على نقلات الوزن)
  const out = [];
  const push = (desc, q, u, up, tot, descEn) => { if (tot == null) return; if (Math.abs(r2(tot)) < 0.005) return; out.push({ description: desc, description_en: descEn || null, qty: q, unit: u, unit_price: up, line_total: r2(tot) }); };
  const base = N(o.c_rate) * (qty != null && qty > 0 ? qty : 1);
  // ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): العمولة مش بتظهر للعميل كسطر على فاتورته — بتتلمّ في سطر النقل، ومبلغها ثابت.
  //   (بيلغي سطر «عمولة ديزل» اللي كان بيتضاف في آخر الدالة.)
  const _commFold = (Array.isArray(o.cp_components) && o.cp_components.length)
    ? r2(o.cp_components.filter(c => c.key === 'commission' && (!c.bearer || c.bearer === 'client') && Number(c.value) > 0 && !(N(o.cp_agreed_client) > 0)).reduce((a, c) => a + Number(c.value), 0))
    : (o.commission_amt != null && N(o.commission_amt) > 0 ? r2(N(o.commission_amt)) : 0);
  // CLIENT-PRICE-SINGLE-SOURCE (قرار محمد 282180975): سطور الفاتورة من مكوّنات الدالة الواحدة نفسها
  //   (سعر المورد · طريق · عطلات · إضافات · المكوّنات اللي على العميل · عمولة ديزل) — مفيش سطر مبني على نولون قديم.
  if (Array.isArray(o.cp_components) && o.cp_components.length) {
    const _agreed = o.cp_agreed_client != null ? Number(o.cp_agreed_client) : 0;
    const _agreedMode = _agreed > 0;
    if (_agreedMode) push('قيمة النقل المتفق عليها', qty, unit, N(o.c_rate), _agreed, 'Agreed transport value');
    for (const c of o.cp_components) {
      if (['insurance', 'admin', 'vat', 'commission'].includes(c.key)) continue;
      if (_agreedMode && ['supplier_price', 'commission'].includes(c.key)) continue;
      if (!(Number(c.value) > 0)) continue;
      if (c.bearer && c.bearer !== 'client') continue;      // اللي على المالك/الشركة أو المورد مش على فاتورة العميل
      push(c.label || c.key, null, null, null, Number(c.value), c.label_en || null);
    }
  } else {
    push('نولون النقل', qty, unit, N(o.c_rate), base);
    push('بياتات', null, null, null, N(o.c_overnight));
    push('رسوم طريق', null, null, null, N(o.c_road));
  }
  // العطلة القديمة (c_det) بتتحاسب بس لو المفتاح مفتوح **و**النقلة على النظام القديم — غير كده بتتشال من الفاتورة
  const _useOldDet = dwellInvoiceOn() && dwellSystemOf(o) !== 'dwell_fee';
  // DWELL-LEGACY-LINE-KEPT (١ يناير ٢٠٢٧): سطر العطلة القديم (c_det) مايدخلش وعاء إعادة بناء السطور هنا،
  // لأن إعادة البناء بتحوّل الفاتورة لسطر «قيمة النقل» واحد فيبلع سطر العطلة (كان بيختفي من مستند رايح للعميل).
  // بيضاف تحت بعد إعادة البناء، زي سطر dwell_fee بالظبط — قرار main ٣١ ديسمبر: «النقلة القديمة تفضل بسطرها اللي اتسجل وقتها».
  const _oldDetAmt = (_useOldDet && !(Array.isArray(o.cp_components) && o.cp_components.length)) ? r2(N(o.c_det)) : 0;
  // commission_part علامة على السطر بتخلّي ضريبة ETA تتوزّع على نفس المبلغ بالظبط (شوف etaLinesFromInvoiceLines).
  if (_commFold > 0) {
    const _fl0 = out.find(x => /^(نولون النقل|قيمة النقل المتفق عليها|قيمة النقل)/.test(String(x.description || '')));
    if (_fl0) { _fl0.line_total = r2(_fl0.line_total + _commFold); _fl0.commission_part = _commFold; }
    else out.push({ description: 'نولون النقل', description_en: 'Transport freight', qty, unit, unit_price: N(o.c_rate), line_total: _commFold, commission_part: _commFold });
  }
  // EX-108 (قرار محمد 2026-12-12): الرسوم الإدارية سطر صريح على نولون النقل، قبل الضريبة.
  //   النسبة من pricelayer (ratesFor) — المصدر الواحد لكل نسبة فلوس. مش من إعداد تاني.
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — أمر-٢٧٦): نسبة الإداري من **نسبة النقلة** لو ليها نسبة خاصة،
  // وإلا الافتراضي. قبل كده كانت دايمًا نسبة الحالة الافتراضية، فكانت الفاتورة تطبع رقم غلط
  // على أي نقلة بنسبة معدّلة.
  // العيب اللي اتصلّح هنا (٢٥ ديسمبر): كنت بستخدم `opCode` جوه linesFor() وهو مش معرّف فيها (البارامتر اسمه o)،
  // فإصدار أي فاتورة كان بيرمي ReferenceError: opCode is not defined — مسار فواتير كامل واقع.
  // النقلة بتوصل هنا كـ`o` والكود بتاعها `o.code`.
  // CLIENT-PRICE-SINGLE-SOURCE (قرار محمد 282180975): لو سعر العميل جاي من الدالة الواحدة، الإداري هو اللي حسبته الدالة
  // (نسبة على سعر العميل نفسه) — مفيش حساب موازي بنسبة على نولون قديم.
  const afp = adminRateFor(o && o.code);
  // ADMIN-BASE-ONE (٣١ ديسمبر ٢٠٢٦): وعاء الإداري واحد في المسارين — سعر النقل قبل الضريبة، من غير قسط التأمين.
  //   القسط مش بند على العميل (قرار ٢١ ديسمبر)، فمايدخلش وعاء الإداري. نفس الوعاء في pricelayer.splitPrice و moneyrule.build.
  //   قبل كده المسار القديم (نقلة من غير cp_admin) كان بيزوّد القسط على الوعاء ⇒
  //   الإداري في الفاتورة أكبر من الإداري في التقسيم على أي نقلة عليها قسط.
  const adminAmt = (o && o.cp_admin != null) ? r2(N(o.cp_admin)) : (afp > 0 ? r2(r2(base) * afp) : 0);
  // قرار محمد ٢١ ديسمبر (نهائي): العميل بيشوف سعر رحلة واحد — مفيش سطر تأمين منفصل.
  //   القسط مدفون في الريت، وبيتخصم جوّاه قبل التوزيع (pricelayer.splitPrice).
  // قرار محمد ٢٢ ديسمبر: رسم البوليصة الورقية ٢٥٠ جنيه بند مارّ على العميل — بيظهر بس لما البوليصة
  // الورقية مطلوبة فعلًا (need_waybill = نعم وحالتها مش «غير مطلوبة»). ومش عليه عمولة.
  // PAPER-BOL-FEE-SETTING / BOL-FEE-PER-ORDER-OVERRIDE (قرار محمد 281954815 · ٢٨ ديسمبر ٢٠٢٦):
  //   الرسم من bolfee — قيمة واحدة افتراضية من الإعدادات، وتعديل اختياري على النقلة (بسبب ومين وامتى).
  //   مفيش رقم مكتوب هنا خلاص (كان 250 ثابت في الاحتياطي).
  const _pbFee = (String(o.need_waybill || '') === 'نعم' && String(o.paper_waybill_status || '') && String(o.paper_waybill_status || '') !== 'غير مطلوبة')
    ? N(require('./bolfee').feeFor(o.code).fee) : 0;
  // client_price في compute بيضم c_det جوّاه — بنشيله من وعاء الفاتورة عشان العطلة القديمة ماتتحاسبش
  const _prem = (() => { try { return require('./pricelayer').premiumOf(o) || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:543' }); return 0; } })();
  // القسط مدفون في إجمالي النقل (قرار ٢١ ديسمبر) — بيتضاف للوعاء قبل الضريبة، ومش سطر منفصل
  const sub0 = r2(r2((o.client_price != null ? N(o.client_price) : out.reduce((s, l) => s + l.line_total, 0)) - (_useOldDet ? _oldDetAmt : N(o.c_det))) + _prem);
  const sum0 = r2(out.reduce((s, l) => s + l.line_total, 0));
  let lines = out;
  let subtotal = sub0;
  if (Math.abs(sum0 - sub0) > 0.01) {
    lines = [{ description: 'قيمة النقل (الإجمالي المحسوب على النقلة)', description_en: 'Transport freight (total as calculated on the trip)', qty: null, unit: null, unit_price: null, line_total: sub0 }];
  }
  // سطر العطلة الوحيد (لو المفتاح مفتوح) — بعد أي إعادة بناء للسطور عشان مايتشالش
  { const _dl = dwellInvoiceLine(o); if (_dl) { lines = lines.concat([_dl]); subtotal = r2(subtotal + _dl.line_total); } }
  // سطر العطلة القديم (c_det) — بعد إعادة البناء عشان مايتبلعش في «قيمة النقل»
  if (_oldDetAmt > 0) { lines = lines.concat([{ description: 'عطلة', description_en: null, qty: null, unit: null, unit_price: null, line_total: _oldDetAmt }]); subtotal = r2(subtotal + _oldDetAmt); }
  // EXPENSES-ON-INVOICE: مصاريف الطلب اللي على العميل — سطر لكل نوع، والعلامة طول ما المبلغ مش متأكد
  for (const _e of customerExpenses(o)) {
    const _amt = r2(N(_e.amount));
    if (!(_amt > 0)) continue;
    const _pending = !(Number(_e.confirmed) > 0);
    const _desc = String(_e.kind || 'مصروف') + (_pending ? ' — ' + EXPENSE_PENDING_NOTE : '');
    const _descEn = expenseKindEn(_e.kind);
    // ١ يناير ٢٠٢٧: سطر المصروف كان بيطلع من غير وصف إنجليزي ⇒ فاتورة ناقصة لأي عميل إنجليزي.
    lines = lines.concat([{ description: _desc, description_en: _descEn + (_pending ? ' — ' + EXPENSE_PENDING_NOTE_EN : ''), qty: 1, unit: 'بند', unit_price: _amt, line_total: _amt }]);
    subtotal = r2(subtotal + _amt);
  }
  if (adminAmt > 0) {
    // M-436 (قرار محمد ١ يناير ٢٠٢٧ عبر main): الإداري **جوّه** سعر العميل — العميل بيدفع T والبند ده تفصيل جواه.
    //   قبل كده كان بيتضاف على الإجمالي ⇒ العميل بيدفع T + الإداري (زيادة ٣٪ على كل فاتورة).
    //   السطر بيفضل للعرض، وقيمته بتتشال من سطر النقل عشان مجموع السطور يساوي الإجمالي بالقرش.
    const _flA = lines.find((l) => /^(قيمة النقل|نولون)/.test(String(l.description || '')));
    if (_flA) _flA.line_total = r2(N(_flA.line_total) - adminAmt);
    lines = lines.concat([{ description: 'مصاريف إدارية', description_en: 'Administrative fees', qty: null, unit: null, unit_price: null, line_total: adminAmt }]);
    // subtotal ما بيتغيّرش — الإداري متحسب جوّاه خلاص.
  }
  // رسم البوليصة الورقية بند مارّ على العميل — بيتضاف بعد أي إعادة بناء للسطور (سطر «قيمة النقل»)
  // عشان مايتشالش، وبيزيد الإجمالي اللي العميل بيدفعه، ومن غير أي عمولة عليه (pricelayer).
  if (_pbFee > 0) {
    lines = lines.concat([{ description: 'رسم بوليصة ورقية', description_en: 'Paper waybill fee', qty: 1, unit: 'نسخة', unit_price: _pbFee, line_total: _pbFee }]);
    subtotal = r2(subtotal + _pbFee);
  }
  // ٢٩ ديسمبر ٢٠٢٦ (main ١:١١ص — قرار محمد «دالة واحدة والكل يقرا منها»): الفاتورة بتفصّل سطورها،
  //   فالمستهلك مش محتاج يستنتج حاجة بقسمة. النولون الصافي (من غير الإداري) هو أساس التوزيع،
  //   والرسوم المارّة (عطلة · مصاريف على العميل · بوليصة ورقية) بتزيد الإجمالي ومش من حق حد.
  const _fl = lines.find((l) => /^(قيمة النقل|نولون)/.test(String(l.description || '')));
  const _freightGross = _fl ? r2(N(_fl.line_total)) : 0;
  const _commInFreight = _fl && _fl.commission_part ? r2(N(_fl.commission_part)) : 0;   // العمولة اتلمّت في السطر — مش من أساس التوزيع
  return { currency: cur, subtotal, lines,
    freight: r2(_freightGross - _commInFreight),   // أساس التوزيع: النولون من غير العمولة (والإداري بقى سطر مستقل)
    admin: r2(adminAmt),
    pass_through: r2(subtotal - _freightGross - _commInFreight) };  // عطلة + مصاريف + بوليصة — مش من حق حد (M-436: الإداري بقى جوّه سطر النقل)
}

// 2026-12-17 (بند ٤ + ٥): إلغاء دفعة باعتماد مزدوج + مفتاح منع التكرار. الإضافة تراكمية — لا مسح ولا تعديل بيانات.
let _voidMig = false;
function migrateVoids() {
  if (_voidMig) return;
  try {
    // سطر action_log جزء من الإلغاء — لازم الجدول يكون موجود قبل ما نعتمد عليه.
    try { require('./actionlog').ensure(); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'invoices.js:593' });}
    const cols = db.prepare('PRAGMA table_info(invoice_payments)').all().map((c) => c.name);
    if (!cols.length) return;
    if (!cols.includes('voided_at')) db.exec('ALTER TABLE invoice_payments ADD COLUMN voided_at TEXT');
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ١٢:٥٦ · بند ٥): الشيك بيقفل المستحق عند **التحصيل** مش عند التسجيل.
    // الشيك المسجّل من غير تاريخ تحصيل مايتحسبش مدفوع.
    if (!cols.includes('collected_at')) db.exec('ALTER TABLE invoice_payments ADD COLUMN collected_at TEXT');
    if (!cols.includes('collected_by')) db.exec('ALTER TABLE invoice_payments ADD COLUMN collected_by TEXT');
    if (!cols.includes('voided_by')) db.exec('ALTER TABLE invoice_payments ADD COLUMN voided_by TEXT');
    if (!cols.includes('void_reason')) db.exec('ALTER TABLE invoice_payments ADD COLUMN void_reason TEXT');
    if (!cols.includes('idem_key')) db.exec('ALTER TABLE invoice_payments ADD COLUMN idem_key TEXT');
    // ١ يناير ٢٠٢٧ (عيب فلوس على برود): اعتماد إلغاء الدفعة كان بيسيب قيد الـledger حي.
    //   payment_receipts بيحتفظ بـledger_code عشان يقدر يلغي القيد؛ invoice_payments ماكانش بيحتفظ بيه.
    if (!cols.includes('ledger_code')) db.exec('ALTER TABLE invoice_payments ADD COLUMN ledger_code TEXT');
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS ux_inv_pay_idem ON invoice_payments(invoice_no, idem_key) WHERE idem_key IS NOT NULL");
    db.exec("CREATE TABLE IF NOT EXISTS invoice_payment_voids (id INTEGER PRIMARY KEY AUTOINCREMENT, payment_id INTEGER NOT NULL, invoice_no TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'معلق', requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT)");
    backfillPaymentLedgerCodes();
    _voidMig = true;
  } catch (e) { console.error('migrateVoids:', e && e.message); }
}
// ١ يناير ٢٠٢٧ — ربط الدفعة بقيدها في الدفتر (عيب: اعتماد الإلغاء ما كانش بيلغي القيد).
// القيد اللي بيكتبه مسار الدفعة نفسه: type='تحصيل من عميل'، وملاحظاته فيها «دفعة على الفاتورة <الرقم>».
// المطابقة بتربط صف قديم بقيده **لو كان القيد وحيد** — أكتر من واحد = غموض، وما بنختارش بالبركة.
const PAY_LEDGER_TYPE = 'تحصيل من عميل';
function payLedgerCandidates(payId, invoiceNo, party, amount, at) {
  return db.prepare(
    "SELECT l.code FROM ledger l WHERE l.type=? AND COALESCE(l.party,'')=COALESCE(?,'') AND ROUND(COALESCE(l.net,0),2)=ROUND(?,2)" +
    " AND COALESCE(l.date,'')=? AND COALESCE(l.notes,'') LIKE ?" +
    " AND NOT EXISTS (SELECT 1 FROM invoice_payments p2 WHERE p2.id<>? AND COALESCE(p2.ledger_code,'')=l.code)"
  ).all(PAY_LEDGER_TYPE, party, amount, String(at || '').slice(0, 10), '%دفعة على الفاتورة ' + invoiceNo + '%', Number(payId) || 0);
}
function backfillPaymentLedgerCodes() {
  const out = { linked: 0, ambiguous: 0, scanned: 0 };
  try {
    // الدفتر بيسجل تحصيلات الفواتير من ١٩ ديسمبر ٢٠٢٦ — اللي قبل كده مفيش له قيد يتلغي.
    const rows = db.prepare("SELECT p.id, p.invoice_no, p.amount, p.at, i.party_code FROM invoice_payments p LEFT JOIN invoices i ON i.invoice_no=p.invoice_no WHERE COALESCE(p.ledger_code,'')='' AND COALESCE(p.at,'')>='2026-12-19' LIMIT 2000").all();
    out.scanned = rows.length;
    const upd = db.prepare('UPDATE invoice_payments SET ledger_code=? WHERE id=?');
    for (const r of rows) {
      const c = payLedgerCandidates(r.id, r.invoice_no, r.party_code, r.amount, r.at);
      if (c.length === 1) { upd.run(String(c[0].code), Number(r.id)); out.linked++; }
      else if (c.length > 1) out.ambiguous++;
    }
  } catch (e) { require('./procsafe').note('swallowed_backfill', e, { where: 'invoices.backfillPaymentLedgerCodes' }); }
  return out;
}
// بيرجّع {code} لو الدفعة مربوطة بقيد (أو اتربطت دلوقتي بمطابقة وحيدة)، {code:null} لو مفيش قيد أصلًا،
// و{ambiguous:n} لو فيه أكتر من قيد محتمل — ساعتها الإلغاء بيتوقف بدل ما يختار غلط.
function paymentLedgerCode(pay, invoiceNo) {
  const cur = String((pay && pay.ledger_code) || '').trim();
  if (cur) return { code: cur };
  const inv = db.prepare('SELECT party_code FROM invoices WHERE invoice_no=?').get(invoiceNo) || {};
  const c = payLedgerCandidates(pay.id, invoiceNo, inv.party_code, N(pay.amount), pay.at);
  if (c.length === 1) {
    const code = String(c[0].code);
    db.prepare('UPDATE invoice_payments SET ledger_code=? WHERE id=?').run(code, Number(pay.id));
    return { code, linked_now: true };
  }
  if (c.length > 1) return { code: null, ambiguous: c.length };
  return { code: null };
}

migrateVoids();

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ١٢:٥٦ · بند ٥): الشيك بيقفل المستحق عند **التحصيل**، مش عند التسجيل.
//   دفعة بوسيلة «شيك» من غير `collected_at` = مسجّلة ومش محصّلة ⇒ مايتحسبش مدفوع، والمستحق بيفضل مفتوح.
//   أي وسيلة تانية (كاش/تحويل/إنستاباي/محفظة) بتقفل عند التسجيل زي ما هي.
const CHEQUE_RX = /شيك|cheque|check/i;
function isCheque(method) { return CHEQUE_RX.test(String(method || '')); }
function paidOf(invoiceNo) {
  const rows = db.prepare("SELECT amount, method, collected_at, voided_at FROM invoice_payments WHERE invoice_no=?").all(invoiceNo);
  let sum = 0;
  for (const p of rows) {
    if (String(p.voided_at || '')) continue;                       // ملغية
    if (isCheque(p.method) && !String(p.collected_at || '')) continue;   // شيك لسه ماتحصّلش
    sum += N(p.amount);
  }
  return r2(sum);
}
// تحصيل شيك: بيفتح المستحق. أي وسيلة تانية مش محتاجة النداء ده.
function collectCheque(paymentId, at, by) {
  const p = (() => { try { return db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(paymentId); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:628' }); return null; } })();
  if (!p) return { ok: false, code: 'NOT_FOUND', message: 'دفعة رقم ' + paymentId + ' مش موجودة' };
  if (String(p.voided_at || '')) return { ok: false, code: 'VOIDED', message: 'الدفعة ملغية — مش ممكن تتحصّل' };
  if (!isCheque(p.method)) return { ok: false, code: 'NOT_CHEQUE', message: 'الوسيلة «' + (p.method || '') + '» مش شيك — بتتقفل عند التسجيل' };
  try {
    db.prepare('UPDATE invoice_payments SET collected_at=?, collected_by=? WHERE id=?').run(at || new Date().toISOString().slice(0, 10), by || null, paymentId);
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'invoices.js:634' }); return { ok: false, code: 'COLLECT_FAILED', message: String((e && e.message) || e) }; }
  try { D.bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:635' });}
  return { ok: true, id: paymentId, invoice_no: p.invoice_no, collected_at: at || new Date().toISOString().slice(0, 10) };
}
function outstandingOf(inv) { return r2(N(inv.total) - paidOf(inv.invoice_no)); }

// ---------- سلامة الفاتورة (بند ٣٨١: «فواتير من غير خطأ») ----------
// بيتأكد إن الفاتورة متسقة مع سطورها: مجموع السطور = الإجمالي قبل الضريبة، والضريبة = الوعاء × النسبة،
// والإجمالي = قبل الضريبة + الضريبة، ومفيش فاتورتين صادرتين لنفس النقلة. بيرجّع {ok, problems[]}.
function integrity(invoiceNo) {
  const no = String(invoiceNo || '');
  const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(no);
  if (!inv) return { ok: false, invoice_no: no, problems: ['الفاتورة غير موجودة'] };
  const problems = [];
  const lines = db.prepare('SELECT * FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(no);
  const lsum = r2(lines.reduce((a, l) => a + N(l.line_total), 0));
  if (lines.length && Math.abs(lsum - r2(N(inv.subtotal))) > 0.01) problems.push('مجموع السطور ' + lsum + ' مش مطابق للإجمالي قبل الضريبة ' + r2(N(inv.subtotal)));
  if (!lines.length) problems.push('الفاتورة من غير سطور');
  // ٣١ ديسمبر ٢٠٢٦ (توحيد الوحدة): invoices.vat_rate متخزن **كسر** (٠٫١٤) زي كل النظام.
  //   الفحص كان بيقسم على ١٠٠، فكان بيقارن ١٫٤٪ بالضريبة الحقيقية ١٤٪ ⇒ كل فاتورة عليها ضريبة بتطلع «مش مطابقة».
  const wantVat = r2(N(inv.subtotal) * N(inv.vat_rate));
  if (Math.abs(wantVat - r2(N(inv.vat_amount))) > 0.01) problems.push('الضريبة ' + r2(N(inv.vat_amount)) + ' مش مطابقة للنسبة ' + r2(N(inv.vat_rate) * 100) + '% (' + wantVat + ')');
  if (Math.abs(r2(N(inv.subtotal) + N(inv.vat_amount)) - r2(N(inv.total))) > 0.01) problems.push('الإجمالي ' + r2(N(inv.total)) + ' مش مطابق لقبل الضريبة + الضريبة');
  if (N(inv.vat_amount) > 0 && String(inv.vat_base == null ? '' : inv.vat_base).trim().toLowerCase() === 'undetermined') problems.push('ضريبة بلا وعاء محدد');
  if (inv.op_code) { const dup = db.prepare("SELECT COUNT(*) c FROM invoices WHERE op_code=? AND invoice_no<>? AND COALESCE(status,'')<>'ملغاة' AND CAST(COALESCE(is_test,0) AS REAL)=0").get(inv.op_code, no); if (dup && dup.c > 0) problems.push('يوجد ' + dup.c + ' فاتورة تانية لنفس النقلة ' + inv.op_code); }
  return { ok: problems.length === 0, invoice_no: no, op_code: inv.op_code || null, total: r2(N(inv.total)), lines: lines.length, problems: problems };
}

function partyOutstanding(partyCode) {
  const rows = db.prepare("SELECT invoice_no,total FROM invoices WHERE party_code=? AND status='صادرة'").all(partyCode);
  return r2(rows.reduce((s, r) => s + outstandingOf(r), 0));
}

// 2026-12-12 (قرار محمد): السقف الافتراضي لكل عميل = ٠، والصفر يمنع لا يمر.
// لا صف = سقف صفر. والسقف يُفتح بقرار من المحاسب أو الإدارة فقط.
// ---------- الرصيد الدائن للعميل (بند ١٨٩ — قرار محمد ١٨ ديسمبر) ----------
// الزيادة أقل من ٥٠٠٠ = رصيد يتخصم آليًا من أول فاتورة جديدة. ٥٠٠٠ وأكتر = «رد مطلوب» بقيد عكسي
// في الدفتر، وبيتعلّم كده لحد ما الحسابات تعمل القيد العكسي (الدفعة نفسها مش بتولّد قيد في الدفتر).
const CREDIT_REFUND_MIN = 5000;
function creditOf(partyCode, cur) {
  // 2026-12-20: كان فيه catch بيرجع 0 — يعني أي خطأ في القاعدة كان بيظهر كـ«مفيش رصيد».
  // ده خطر ائتمان: صفر معناه إن العميل مالوش فلوس عندنا، والخطأ الحقيقي كان بيختفي.
  // دلوقتي: استعلام سليم بيرجع مجموع (وصفر لو مفيش صفوف)، وأي خطأ قاعدة بيانات بيرمي.
  const r = db.prepare("SELECT COALESCE(SUM(remaining),0) s FROM client_credits WHERE party_code=? AND currency=? AND COALESCE(refund_state,'رصيد')='رصيد'").get(String(partyCode || ''), String(cur || 'جنيه'));
  if (!r) return 0;
  return r2(r.s);
}
function addCredit({ party, cur, amount, source, ref, user, note, spendable }) {
  const amt = r2(N(amount)); if (!(amt > 0)) return null;
  // spendable: رصيد قابل للاستخدام مهما كان المبلغ — شحن المحفظة (قرار محمد ٢٩/١٢: الـ٥٠٠٠ مش حد للمحفظة).
  const state = (spendable === true) ? 'رصيد' : (amt >= CREDIT_REFUND_MIN ? 'رد مطلوب' : 'رصيد');
  // created_at مكتوب هنا كمان: على برود العمود ده NOT NULL من المخطط القديم ومش بياخد default،
  // فلو الـINSERT ممررهوش بيرمي "NOT NULL constraint failed" — ده اللي كان بيخلي إضافة الرصيد تفشل.
  const at = now();
  // ref (العمود القديم) مكتوب كمان جنب source_ref — الصف يبقى بنفس الشكل من المسارين.
  const refv = String(ref || '').slice(0, 60) || null;
  const r = db.prepare('INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,source_ref,ref,at,created_at,created_by,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(String(party || ''), String(cur || 'جنيه'), amt, state === 'رصيد' ? amt : 0, state, String(source || '').slice(0, 40) || null, refv, refv, at, at, (user && user.username) || null, String(note || '').slice(0, 200) || null);
  audit((user && user.username) || 'system', state === 'رصيد' ? 'client_credit_add' : 'client_credit_refund_due', String(ref || party), { amount: amt, currency: cur || 'جنيه', state: state });
  return { id: Number(r.lastInsertRowid), state: state, amount: amt };
}
function useCredit(partyCode, cur, want, invoiceNo, user) {
  let left = r2(N(want)); if (!(left > 0)) return 0; let used = 0;
  const rows = db.prepare("SELECT * FROM client_credits WHERE party_code=? AND currency=? AND remaining>0 AND COALESCE(refund_state,'رصيد')='رصيد' ORDER BY id").all(String(partyCode || ''), String(cur || 'جنيه'));
  for (const row of rows) { if (left <= 0) break; const take = Math.min(r2(N(row.remaining)), left); if (!(take > 0)) continue;
    db.prepare('UPDATE client_credits SET remaining=? WHERE id=?').run(r2(N(row.remaining) - take), row.id);
    db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,reference,note,received_by) VALUES(?,?,?,?,?,?,?,?)')
      .run(invoiceNo, now(), take, cur || 'جنيه', 'رصيد دائن', 'CREDIT-' + row.id, 'خصم آلي من رصيد دائن', (user && user.username) || null);
    used = r2(used + take); left = r2(left - take); }
  if (used > 0) audit((user && user.username) || 'system', 'client_credit_used', invoiceNo, { used: used, currency: cur || 'جنيه' });
  return used;
}

// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٨:٢٩م — بيلغي ٠٤٦ في النقطة دي): البوابة شغالة على الفاتورة كمان.
// الحد صفر ⇒ الآجل مرفوض والكاش بيعدي · فوق الحد ⇒ منع (٤٠٢) · داخل الحد ⇒ عدّي · وضع warn بيسجّل ويعدّي.
// المسارين (إصدار مباشر + إصدار مسودة) بيمروا من هنا — تعريف واحد للقرار.
function creditGateOrThrow(user, partyCode, terms, amount, ref) {
  if (terms === 'cash') return { block: false, cash: true };
  const cr = creditCheck(partyCode, amount);
  const mode = require('./credit-gate').mode();
  if (cr && cr.block && mode === 'block') {
    try { audit(user, 'invoice_credit_blocked', 'invoices', ref || '', { limit: cr.limit, after: cr.after, outstanding: cr.outstanding, amount: amount, terms: terms }); } catch (e) { require('./procsafe').note('invoices', e, { where: 'invoices.js' }); }
    const err = new Error('حد ائتمان العميل ' + String(partyCode || '') + ': الالتزام بعده ' + cr.after + ' والحد ' + cr.limit + ' — الفاتورة مش بتطلع بالأجل فوق الحد. ارفع الحد أو خلّي الدفع كاش/عند التسليم.');
    err.status = 402; err.code = 'CREDIT_OVER_LIMIT'; err.extra = { limit: cr.limit, after: cr.after, outstanding: cr.outstanding, terms: terms };
    throw err;
  }
  if (cr && cr.block) { try { audit(user, 'credit_over_no_block', 'invoices', ref || '', { limit: cr.limit, after: cr.after, outstanding: cr.outstanding, amount: amount, mode: mode }); } catch (e) { require('./procsafe').note('invoices', e, { where: 'invoices.js' }); } }
  return cr;
}

function creditCheck(partyCode, addAmount) {
  let lim = db.prepare('SELECT * FROM client_credit_limits WHERE party_code=? AND active=1').get(partyCode);
  if (!lim) {   // EX-107: السقف الحقيقي بيتكتب على الطرف (parties) وفيه شاشة بتملاه — الجدول التاني احتياطي
    // 2026-12-20: كان فيه catch بيبلع أي خطأ. «مفيش صف» مش خطأ (.get بترجع undefined)،
    // وأي خطأ تاني (عمود ناقص/جدول مش موجود) المفروض يبان مش يتحول لـ«مفيش سقف».
    const p = db.prepare('SELECT credit_limit, credit_days FROM parties WHERE 1=1' + D.noTest('parties') + ' AND code=?').get(partyCode);
    if (p && N(p.credit_limit) > 0) lim = { limit_amount: N(p.credit_limit), currency: 'جنيه', set_by: 'parties', set_at: null, from_parties: true, credit_days: p.credit_days };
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
// TERMS-ONE-LIST (٣١ ديسمبر ٢٠٢٦): مفيش قايمة تانية هنا. التصنيف من payterms.classify
//   (كاش: immediate · advance · on_delivery — آجل: credit). قبل كده «immediate» كانت
//   غير معروفة هنا، فالطلب اللي شرطه «فوري» كان بيدخل بوابة الائتمان بدل مسار الكاش.
function payTermsOf(o) {
  const own = String((o && o.pay_terms) || '').trim();
  let pt = own;
  if (!pt && o && o.offer) { try { const r = db.prepare('SELECT pay_terms FROM offers WHERE code=?').get(o.offer); pt = String((r && r.pay_terms) || '').trim(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:754' }); pt = ''; } }   // الصف المحسوب لا يحمل pay_terms
  if (!pt && o && o.client) {   // لا pay_terms على الطرف: نستدل من إعداد الائتمان — سقف أو أيام آجل = عميل آجل
    try { const r = db.prepare('SELECT credit_limit, credit_days FROM parties WHERE code=?').get(o.client); if (r && (N(r.credit_limit) > 0 || N(r.credit_days) > 0)) pt = 'آجل'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:756' }); pt = ''; }
  }
  if (!pt) return 'unknown';
  return require('./payterms').classify(pt);
}
function createFromOp({ opCode, dueDays, user, notes }) {
  const o = computedOp(opCode);
  if (!o) { const e = new Error('النقلة غير موجودة أو غير محسوبة'); e.status = 404; throw e; }
  const dup = db.prepare("SELECT invoice_no FROM invoices WHERE op_code=? AND status='صادرة'").get(opCode);
  if (dup) { const e = new Error('توجد فاتورة صادرة بالفعل لهذه النقلة: ' + dup.invoice_no); e.status = 409; e.invoice_no = dup.invoice_no; throw e; }
  assertMoneyAllowed(o.client);   // بوابة تصنيف الطرف (unknown ⇒ ممنوع)
  const { currency, subtotal, lines, freight: _freightLine, admin: _adminLine, pass_through: _passThroughLine } = linesFor(o);
  if (!lines.length || subtotal <= 0) { const e = new Error('النقلة ليس فيها مبلغ عميل محسوب — لن تُولَّد الفاتورة على رقم غير موجود'); e.status = 400; throw e; }
  // قرار main ٢٢ ديسمبر ٢٠٢٦: الفاتورة الصادرة حدث محاسبي (بتتقيد في الدفتر)، فمينفعش تطلع
  // على سعر لسه بانتظار الموافقة الإدارية — وإلا الدفتر هيعترف بمستحق غير معتمد.
  { const _AP = require('./approve');
    if (!_AP.isApproved(o)) { const e = new Error('سعر النقلة لسه بانتظار الموافقة الإدارية — الفاتورة مش بتطلع على سعر غير معتمد.'); e.status = 400; e.code = 'INVOICE_PRICE_NOT_APPROVED'; throw e; } }
  // INVOICE-NO-CLOSE-CHECK (٢ يناير ٢٠٢٧): الفاتورة كانت بتطلع لنقلة لسه مفتوحة (اتشافت على تيست:
  //   INV-2027-000001 طلعت والنقلة مش مقفولة). الشرط ده **جنب** شرط الموافقة مش بدله — الاتنين لازم يتحققوا:
  //   سعر معتمد **و** النقلة مقفولة (closed_at متسجل بإثبات تسليم).
  // CLOSE-ON-READ (٢ يناير ٢٠٢٧): النقلة القديمة اللي اتسجلت «تم التسليم» قبل نشر الإقفال التلقائي
  //   مالهاش أي مسار يقفلها (إعادة تسجيل المرحلة بترجع «مسجلة بالفعل») ⇒ الفاتورة تفضل مرفوضة للأبد.
  //   الإقفال هنا بنفس شرط pflow: مسلمة + POD + closed_at فاضي. مسلمة بلا POD ⇒ مفيش إقفال.
  try { require('./pflow').ensureClosed(String(opCode), 'system'); }
  catch (_ecl) { try { require('./procsafe').note('swallowed_write', _ecl, { where: 'invoices.js:ensureClosed' }); } catch (_e2) {} }
  { const _cl = db.prepare('SELECT closed_at, proof_doc_id FROM operations WHERE code=?').get(String(opCode)) || {};
    if (!_cl.closed_at) { const e = new Error('لازم تقفل النقلة الأول قبل إصدار الفاتورة — مفيش فاتورة على نقلة مفتوحة (إثبات التسليم هو اللي بيقفلها).'); e.status = 400; e.code = 'INVOICE_TRIP_NOT_CLOSED'; throw e; } }
  // 2026-12-21 (تدقيق النسب — قرار محمد ١٩ ديسمبر): سعر العميل بيتقارن بـpricelayer.splitPrice
  //   (٨٧٪ عربية · ٨٪ ديزل · ٥٪ وكيل، والتأمين بيتخصم قبل التوزيع).
  //   المرحلة ١ (دي): مقارنة مسجلة في audit بس — صفر تغيير في السلوك لحد ما الأرقام تتأكد على التيست.
  //   المرحلة ٢ (بعد التيست): استبدال subtotal بـ_split.invoice لما _split.ok.
  //   حقل السعر: o.client_price — نفس الحقل اللي linesFor(o) بياخد منه الإجمالي (sub0)، والاحتياطي subtotal. مفيش تخمين.
  //   قسط التأمين: بيتاخد من ins_price على النقلة (قرار محمد ١٩ ديسمبر / تنفيذ ٢١ ديسمبر) — بيتخصم من الوعاء قبل التوزيع.
  // بوابة (قرار محمد ٢١ ديسمبر): ممنوع حالة تدفع فيها ديزل قسط تأمين ومتحصلوش من العميل.
  {
    const _PL = require('./pricelayer');
    const _p0 = o.client_price != null ? N(o.client_price) : subtotal;
    const _g = _PL.insuranceGuard(o, _p0);
    if (!_g.ok) { const e = new Error(_g.message); e.status = 400; throw e; }
  }
  // بند محمد ١١:٣٥م (٢٥ ديسمبر): نسب النقلة مش مقروءة من الداتابيز ⇒ الفاتورة ماتطلعش.
  //   كان resolveOrThrow بيترمي جوه try/catch اللي تحت، والـcatch بيسجل وينسى ⇒ الفاتورة بتطلع بنسب الإعدادات.
  //   دلوقتي القراءة بره الـcatch: فشلها = ٤٠٩ + تنبيه بالسبب والنقلة، ومفيش أي رجوع لنسب الإعدادات.
  let _ovp;
  try { _ovp = require('./invoicesplit').resolveOrThrow(opCode); }
  catch (e) {
    try { audit(user, 'invoice_rates_unreadable', opCode, { err: String((e && e.message) || e).slice(0, 200), code: (e && e.code) || null }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'invoices.js:792' });}
    const err = new Error('نسب النقلة مش مقروءة من الداتابيز — الفاتورة ماتطلعش. النقلة: ' + opCode + ' · السبب: ' + String((e && e.message) || e).slice(0, 160));
    err.status = 409; err.code = 'INVOICE_RATES_UNREADABLE'; err.op_code = opCode; throw err;
  }
  let _split = null;
  try {
    const PL = require('./pricelayer');
    // ٢٩ ديسمبر ٢٠٢٦ (main): أساس التوزيع = **سطر النولون من الفاتورة نفسها** من غير الإداري،
    //   مش سعر العميل ومش قسمة. الفاتورة هي اللي بتفصّل، والدالة بتقرا منها (مش العكس).
    const _price = _freightLine > 0 ? _freightLine : (o.client_price != null ? r2(N(o.client_price) + PL.premiumOf(o)) : subtotal);
    const _ins = 0;   // قرار محمد ٢١ ديسمبر (نهائي): الوعاء = الريت + القسط، بلا خصم — القسط مدفون في الإجمالي
    // 2026-12-21: نسبة النقلة الخاصة (op_split) لازم تدخل الحساب — كانت بتتجاهل في الفاتورة.
    // MONEY-CATCH-1222: كان catch صامت بيرجّع null → التوزيع بيتحسب بنسب الإعدادات بدل نسب النقلة.
    // بقى fail-closed: فشل قراءة النسب بيوقف الحساب بدل ما يعدّي بصمت.
    // (القراءة اتنقلت فوق الـtry — فشلها ٤٠٩ ومش بيتسجل وينسى)
    const _rv = _ovp ? { source: 'trip' } : { source: 'settings' };
    // سعر المورد بيدخل قاعدة العمولة، والرسوم المارّة (البوليصة الورقية) بتتستبعد منها
    // ٢٨ ديسمبر ٢٠٢٦ (BOL-FEE-PER-ORDER-OVERRIDE): _pbFee كان مش معرّف هنا (معرّف جوّه linesFor) — كان ReferenceError
    // بيتاخد في catch صامت، فالمراجعة ماكانتش بتتنفذ خالص. بقى بيتقري من bolfee بنفس مصدر الفاتورة.
    const _pbFeeAudit = (String(o.need_waybill || '') === 'نعم' && String(o.paper_waybill_status || '') && String(o.paper_waybill_status || '') !== 'غير مطلوبة')
      ? N(require('./bolfee').feeFor(o.code).fee) : 0;
    let _basisAudit = null;
    // ١ يناير ٢٠٢٧ (OPSPLIT-PER-TRIP-3-FAILS · SILENT-CATCH-4784): فشل قراءة نسب النقلة كان بيتبلع
    // ويرجّع null، فالفاتورة تتحسب بنسب الإعدادات من غير أي أثر. بقى يتسجل في التدقيق بكوده.
    try { _basisAudit = require('./tripsplit').resolve(opCode).basis; }
    catch (e) {
      _basisAudit = null;
      try { audit(user, 'invoice_trip_rates_failed', opCode, { error: String((e && e.message) || e) }); }
      catch (e2) { try { require('./procsafe').note('swallowed_write', e2, { where: 'invoices.js:invoice_trip_rates_failed' }); } catch (e3) { } }
    }
    _split = PL.splitPrice(_price, String(o.case_key || 'single'), N(o.supplier_price) || null, _ins, _ovp, { passThrough: _passThroughLine, commissionBase: _basisAudit });
    if (_split && _split.ok) audit(user, 'invoice_pricelayer_check', opCode, {
      subtotal: subtotal, freight: _freightLine, admin_line: _adminLine, pass_through: _passThroughLine,
      split_invoice: _split.invoice, split_owner: _split.cost_budget, split_admin: _split.admin, split_agent: _split.agent, split_diesel: _split.dizel_take,
      // ٢٩ ديسمبر ٢٠٢٦: المقارنة **بند بند** — الإجمالي الصح مش دليل (درس حالة B).
      expect_invoice: r2(_freightLine + _adminLine),
      diff_invoice: r2((_split.invoice || 0) - r2(_freightLine + _adminLine)),
      diff_admin: r2((_split.admin || 0) - _adminLine),
      insurance: _ins, rates_source: (_rv && _rv.source) || 'settings', rates: _ovp || null, commission_base: _split.comm_base_kind, commission_base_amount: _split.comm_base });
    else audit(user, 'invoice_pricelayer_check_fail', opCode, { subtotal: subtotal, code: (_split && _split.code) || null, price: _price });
    // ٢٩ ديسمبر ٢٠٢٦: أي فرق بين الدالة والفاتورة **بيتعمله تدقيق باسمه** ومش بيعدّي صامت.
    //   الإجمالي المتوقع من الدالة = النولون + الإداري + الرسوم المارّة، ومقارنته بالإجمالي المفصّل.
    if (_split && _split.ok) {
      const _exp = r2((_split.invoice || 0) + (_passThroughLine || 0));
      if (Math.abs(_exp - subtotal) > 0.01 || Math.abs((_split.admin || 0) - _adminLine) > 0.01) {
        try { audit(user, 'invoice_split_mismatch', opCode, { subtotal: subtotal, from_function: _exp, diff: r2(_exp - subtotal), admin_line: _adminLine, admin_function: _split.admin, freight: _freightLine, pass_through: _passThroughLine }); } catch (e3) { require('./procsafe').note('swallowed_write', e3, { where: 'invoices.js:830' }); }
      }
    }
  } catch (e) { try { audit(user, 'invoice_pricelayer_check_err', opCode, { err: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'invoices.js:833' });} }
  // EX-105 (قرار محمد 2026-12-12): السقف أداة إدارية للعميل الآجل فقط. الكاش/الدفع عند التسليم لا يحتاج سقف،
  //   وطريقة الدفع إن لم تكن مسجلة أو مفهومة: نقف ونسأل — لا نمر.
  const _terms = payTermsOf(o);
  if (_terms === 'unknown') {
    const e = new Error('طريقة الدفع غير مسجَّلة على النقلة ولا على العميل «' + (o.client || '') + '» — حدّدها (كاش/عند التسليم أو آجل) قبل إصدار الفاتورة.');
    e.status = 400; throw e;
  }
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٨:٢٩م): البوابة شغالة على الفاتورة — الآجل فوق الحد ممنوع (٤٠٢)، والكاش بيعدي.
  const cr = creditGateOrThrow(user, o.client, _terms, subtotal, (o && (o.code || o.op_code)) || '');
  const serviceCode = String(o.c_calc || o.calc || 'trip_lump').trim() || 'trip_lump';
  const vb = vatBaseFor(serviceCode);
  if (vb.defaulted) { try { audit(user, 'vat_base_default', 'invoices', serviceCode, { reason: vb.defaulted, invalid: vb.invalid || null, base: vb.base, op: opCode }); } catch (e) { require('./procsafe').note('invoices', e, { where: 'invoices.js' }); } }
  // 2026-12-12 (قرار محمد): الوعاء يُحفظ على الفاتورة وقت الإصدار — الإعداد العام للفواتير الجديدة فقط،
  //   والفاتورة الصادرة معناها لا تتغير إن تغيّر الإعداد بعد ذلك.
  const vatBase = vb.set ? vb.base : 'undetermined';
  const vatRate = _vatRateOrRefuse(o);
  // CINV-INVOICE-PARITY (٢٨ ديسمبر): الوعاء الضريبي = سعر العميل + التأمين **بدون الإداري** — نفس قاعدة clientprice
  // المكتوبة («الأساس = سعر العميل قبل الإداري + التأمين») ونفس اللي cinv بيحسبه. الفاتورة لازم تساوي المستحق.
  // قرار محمد ٢٨ ديسمبر (285165102): الوعاء الضريبي = سعر العميل + الإداري — **بدون أي قسط تأمين**،
  // والإداري محسوب على سعر العميل لوحده (التأمين برّه الحساب).
  const _vatBaseAmt = r2(Math.max(0, r2(subtotal - (require('./pricelayer').premiumOf(o) || 0))));
  const _vt = vatOf(o, vb, _vatBaseAmt);
  const vatAmount = _vt.amount;
  const total = r2(subtotal + vatAmount);
  require('./vatguard').assertTotal({ base: subtotal, vat: vatAmount, total: total, on: vatOf(o, vb, subtotal).applies, where: 'فاتورة العميل ' + opCode });   // VAT-NO-HIDDEN-ANYWHERE
  const issue = now().slice(0, 10);
  const due = dueDays != null && dueDays !== '' ? require('./dzday').addDays(require('./dzday').today(), N(dueDays)) : null;   // 2026-12-18: ميعاد الاستحقاق من يوم القاهرة
  let invNo = null;
  D.tx(() => {   //   IMMEDIATE حتى لا يتداخلا تخصيص الرقم والكتابة
    invNo = nextNo('INV-' + issue.slice(0, 4) + '-', 'inv-' + issue.slice(0, 4));
    db.prepare(`INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,subtotal,vat_rate,vat_amount,total,status,notes,is_test,eta_status,vat_base,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(invNo, opCode, o.client || null, o.client_name || null, issue, due, currency,
      subtotal, vatRate, vatAmount, total, 'صادرة', notes || null, _isTestOp(o), 'not_sent', vatBase, user, now());
    db.prepare('UPDATE invoices SET service_code=? WHERE invoice_no=?').run(serviceCode, invNo);
    let n = 0;
    for (const l of lines) {
      n += 1;
      db.prepare('INSERT INTO invoice_lines(invoice_no,line_no,description,qty,unit,unit_price,line_total) VALUES(?,?,?,?,?,?,?)')
        .run(invNo, n, l.description, l.qty, l.unit, l.unit_price, l.line_total);
    }
    try { db.prepare('UPDATE invoices SET fingerprint=? WHERE invoice_no=?').run(invoiceFingerprint(invNo), invNo); } catch (e) { console.error('fingerprint:', e.message); }
    audit(user, 'invoice_issue', invNo, { op_code: opCode, total, service_code: serviceCode, vat_base: vatBase });
    // SHORTAGE-CREDIT-NOTE (قرار محمد ٢٥ ديسمبر ٢٠٢٦): العجز مابيخصمش من الفاتورة — الفاتورة بتفضل زي ما اتعملت،
    //   والعجز بيطلع إشعار دائن منفصل مربوط بالفاتورة والنقلة (مدين إيراد / دائن عميل).
    //   جوّه نفس المعاملة وبـfail-closed: لو الإشعار مطلعش، الفاتورة ماتطلعش — مايصحّش فاتورة في الدفتر بلا خصم عجزها.
    try { require('./creditnotes').shortageFor(opCode, user, { inTx: true }); }
    catch (e) { const er = new Error('تعذّر إصدار إشعار العجز — الفاتورة لم تُصدر: ' + String((e && e.message) || e)); er.status = 400; er.code = 'SHORTAGE_CN_FAILED'; throw er; }
    // 2026-12-18 (بند ١٨٩ — قرار محمد): الرصيد الدائن بيتخصم آليًا من أول فاتورة جديدة للعميل،
    // بحد أقصى إجمالي الفاتورة، وبيدخل كدفعة بطريقة «رصيد دائن».
    try { const _c = creditOf(o.client, currency); if (_c > 0) { const _u2 = useCredit(o.client, currency, Math.min(_c, total), invNo, user); if (_u2 > 0) { if (r2(total - _u2) <= 0.005) db.prepare("UPDATE invoices SET status='مدفوعة' WHERE invoice_no=?").run(invNo); } } } catch (e) { try { audit((user && user.username) || 'system', 'client_credit_apply_failed', invNo, { err: String((e && e.message) || e).slice(0, 200) }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'invoices.js:883' });} }
  }, 'immediate');
  // بند 465: خطوة ETA بعد ما الفاتورة اتسجلت وخلصت المعاملة (D.tx) — غير متزامنة ومتسامحة مع الفشل،
  // ما بتأخرش ولا بتأثر على رجوع الفاتورة نفسها (raw promise rejection ما توصلش هنا أصلاً: etaProcessInvoice بيمسك كل خطأ جواه).
  const _etaFail = (e) => { try { audit(null, 'eta_invoice_failed', 'invoices', invNo, { err: String((e && e.message) || e).slice(0, 200) }); } catch (_) { console.error('eta_invoice_failed', invNo, e); } };
  try { etaProcessInvoice(invNo).catch(_etaFail); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:888' }); _etaFail(e); }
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
  // 2026-12-12: الرقم الضريبي لا يُطبع إلا لما يصبح مؤكَّدًا من المالك (settings.tax_no_confirmed=true).
  // السبب: قيمته مختلفة بين البيئتين (تيست 762-692-901 · برود 762-692-401) مقابل ETA_SELLER_TRN = 762692901.
  const taxNoRaw = s.company_tax_id || null;
  const taxConfirmed = s.tax_no_confirmed === true || s.tax_no_confirmed === 'true';
  const taxNo = taxConfirmed ? taxNoRaw : null;
  const cr = s.company_cr || null;
  const addr = s.company_address || null;
  // 2026-12-12 (قرار محمد): الفاتورة وثيقة بتصف نفسها — الوعاء بيتقرا من الفاتورة نفسها (invoices.vat_base)،
  //   ليس من إعدادات اليوم. والقاعدة: «غير محدد» مستحيل أن تظهر بجانبها ضريبة محصّلة.
  const VAT_BASE_LABEL = { total: 'إجمالي', commission: 'عمولة', exempt: 'معفى', undetermined: 'غير محدد' };
  const _ib = String(inv.vat_base == null ? '' : inv.vat_base).trim().toLowerCase();
  const _base = VAT_BASE_LABEL[_ib] ? _ib : 'undetermined';
  const _baseLabel = (_base === 'undetermined' && N(inv.vat_amount) > 0) ? 'محسوب وقت الإصدار' : VAT_BASE_LABEL[_base];
  const vatNote = ' — الوعاء: ' + _baseLabel;
  // 2026-12-17 (قرار محمد): صفر يبقى صفر — نسبة النقلة ٠ ما ترجعش لنسبة الإعداد العام في الطباعة
  // UI-098: عرض النسبة من مكان واحد (pct.js) — كسر في التخزين، نسبة في العرض.
  const vatRateText = require('./pct').pctText((inv.vat_rate != null && inv.vat_rate !== '') ? N(inv.vat_rate) : _vatRateOrRefuse(null), 1, 'ar-latin');   // نظام أرقام واحد على الورقة: الفلوس لاتينية ⇒ النسب لاتينية بعلامة ٪
  const rows = lines.map((l) => `<tr><td>${esc(l.description)}</td><td>${l.qty != null ? esc(l.qty) : '—'}</td><td>${esc(l.unit || '—')}</td><td>${l.unit_price != null ? money(l.unit_price, inv.currency) : '—'}</td><td>${money(l.line_total, inv.currency)}</td></tr>`).join('');
  const payRows = pays.length ? pays.map((p) => `<tr><td>${esc(p.at.slice(0, 10))}</td><td>${esc(p.method || '—')}</td><td><span dir="ltr" style="unicode-bidi:isolate">${esc(p.reference || '—')}</span></td><td>${money(p.amount, p.currency || inv.currency)}</td></tr>`).join('') : '<tr><td colspan="4">لا توجد دفعات مسجلة</td></tr>';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة ${esc(inv.invoice_no)}</title>
<style>
@page{size:A4;margin:14mm}
body{font-family:'Readex Pro','Noto Naskh Arabic',sans-serif;color:#15202b;font-size:11px;line-height:1.6;font-feature-settings:'locl' 0;font-variant-numeric:lining-nums tabular-nums}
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
<tr><td class="k">ضريبة القيمة المضافة (${vatRateText})${vatNote}</td><td class="v">${money(inv.vat_amount, inv.currency)}</td></tr>
<tr class="big"><td class="k">الإجمالي</td><td class="v">${money(inv.total, inv.currency)}</td></tr>
<tr><td class="k">المدفوع</td><td class="v">${money(paid, inv.currency)}</td></tr>
<tr><td class="k">المتبقي</td><td class="v">${money(r2(N(inv.total) - paid), inv.currency)}</td></tr></table>
<table><thead><tr><th>تاريخ الدفعة</th><th>الطريقة</th><th>المرجع</th><th>المبلغ</th></tr></thead><tbody>${payRows}</tbody></table>
<div class="ft">${esc(company)} — فاتورة ${esc(inv.invoice_no)} · صادرة في ${esc(inv.issue_date)} · الحالة: ${esc(inv.status)}</div>
</body></html>`;
}

// ---------- الراوتر ----------
async function route({ res, p, method, u, send, bad, nf, req, readBody, forbid }) {
  const canSee = (user) => require('./moneydocs').allows(user, 'invoices', 'view');   // 2026-12-17: القرار من moneydocs — نفس قايمة الأدوار القديمة بالحرف
  if (method === 'GET' && (!p[1] || p[1] === 'list')) {
    if (!canSee(u)) throw forbid('الفواتير للمحاسب والإدارة والتشغيل فقط');
    const q = String(new URL(req.url, 'https://x').searchParams.get('q') || '').trim();
    const rows = q
      ? db.prepare("SELECT * FROM invoices WHERE invoice_no LIKE ? OR op_code LIKE ? OR party_code LIKE ? ORDER BY id DESC LIMIT 200").all('%' + q + '%', '%' + q + '%', '%' + q + '%')
      : db.prepare('SELECT * FROM invoices ORDER BY id DESC LIMIT 200').all();
    // UJ-PERF-01 (2026-12-22): كان كل صف بيسأل مرتين (paidOf + outstandingOf) = ٢×N استعلام
    // (٤٠٠ استعلام لـ٢٠٠ فاتورة). بقى استعلام واحد مجمّع لكل الصفحة.
    const _paid = (() => {
      const m = new Map(); const nos = rows.map((r) => r.invoice_no).filter(Boolean);
      if (!nos.length) return m;
      try {
        const q = db.prepare("SELECT invoice_no, COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no IN (" + nos.map(() => '?').join(',') + ") AND COALESCE(voided_at,'')='' GROUP BY invoice_no");
        for (const x of q.all(...nos)) m.set(x.invoice_no, x.s);
      } catch (e) { console.error('paidBatch:', e && e.message); }
      return m;
    })();
    send(res, 200, rows.map((r) => { const _p = r2(_paid.get(r.invoice_no) || 0); return Object.assign({}, r, { paid: _p, outstanding: r2(N(r.total) - _p) }); }));
    return true;
  }
  // بند ٣٧٦: طابور الفواتير المستحقة (قراءة) + توليد المسودات + إصدار مسودة
  if (method === 'GET' && p[1] === 'auto-queue') {
    if (!canSee(u)) throw forbid('الفواتير للمحاسب والإدارة والتشغيل فقط');
    const rows = autoCandidates();
    send(res, 200, { window_hours: AUTO_WINDOW_HOURS, count: rows.length, late: rows.filter((x) => x.late).length, rows });
    return true;
  }
  if (method === 'POST' && p[1] === 'auto-drafts') {
    if (!require('./moneydocs').allows(u, 'invoices', 'create')) throw forbid('توليد الفواتير للمحاسب والإدارة والتشغيل بس');
    const b = await readBody(req);
    const r = autoGenerateDrafts({ user: u, limit: b && b.limit });
    send(res, 200, Object.assign({ ok: true }, r));
    return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'issue' && p[1] !== 'from-op') {
    if (!require('./moneydocs').allows(u, 'invoices', 'create')) throw forbid('إصدار الفاتورة للمحاسب والإدارة والتشغيل فقط');
    const b = await readBody(req);
    try { send(res, 200, Object.assign({ ok: true }, issueDraft({ opCode: decodeURIComponent(p[1]), dueDays: b && b.due_days, user: u, notes: b && b.notes }))); }
    catch (e) { if (e.status) { send(res, e.status, { error: e.message, code: e.credit ? 'CREDIT_LIMIT' : undefined, credit: e.credit }); return true; } throw e; }
    return true;
  }
  if (method === 'POST' && p[1] === 'from-op') {
    if (!require('./moneydocs').allows(u, 'invoices', 'create')) throw forbid('إصدار الفاتورة للمحاسب والإدارة والتشغيل فقط');
    const b = await readBody(req);
    const opCode = String((b && b.op_code) || '').trim();
    if (!opCode) throw bad('op_code مطلوب');
    try {
      const r = createFromOp({ opCode, dueDays: b && b.due_days, user: u.username, notes: b && b.notes });
      send(res, 200, Object.assign({ ok: true }, r));
    } catch (e) {
      if (e.status === 409 && e.credit) { send(res, 409, { error: e.message, code: 'CREDIT_LIMIT', credit: e.credit }); return true; }
      if (e.status) { send(res, e.status, { error: e.message, code: e.invoice_no ? 'INVOICE_EXISTS' : (e.code || undefined), invoice_no: e.invoice_no }); return true; }
      throw e;
    }
    return true;
  }
  if (p[1] && p[2] === 'print' && method === 'GET') {
    if (!canSee(u)) throw forbid('طباعة الفاتورة للمحاسب والإدارة والتشغيل فقط');
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(decodeURIComponent(p[1]));
    if (!inv) throw nf('الفاتورة غير موجودة');
    // 2026-12-17 (قرار محمد): الوعاء غير محدد = لا طباعة — الفاتورة لا تخرج بضريبة بلا وعاء معروف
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
    // 303 PAY-METHOD-UNVALIDATED (٢٥ ديسمبر): وسيلة الدفع نص حر كان بيتحفظ زي ما هو
    // («شيك مؤجل ٩٠ يوم» اتسجل كأنه تحويل بنكي). الفحص على نفس قايمة payfields.js
    // اللي شاشة الفاتورة بتعرضها — مصدر واحد، مفيش قايمة تانية هنا.
    const payMethod = String((b && b.method) || '').trim().slice(0, 40) || null;
    if (payMethod && require('./payfields').METHODS.indexOf(payMethod) < 0) throw bad('وسيلة دفع غير معتمدة: ' + payMethod + ' — المسموح: ' + require('./payfields').METHODS.join(' / '));
    const idem = String((b && b.idempotency_key) || '').trim().slice(0, 120) || null;
    if (idem) {
      const dup = db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=? AND idem_key=?').get(inv.invoice_no, idem);
      if (dup) { send(res, 200, { ok: true, duplicate: true, payment_id: Number(dup.id), invoice_no: inv.invoice_no, paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv) }); return true; }
    }
    let id = null, creditOut = null;
    try {
      // 2026-12-17 (بند ٥): الفحص والكتابة في نفس المعاملة بـBEGIN IMMEDIATE.
      D.tx(() => {
        const cur = outstandingOf(db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(inv.invoice_no));
        // 2026-12-18 (بند ١٨٩ — قرار محمد): الدفعة الأكبر من المتبقي مبقتش تترفض. اللي بيتسدد على الفاتورة
        // = المتبقي بس، والزيادة تروح رصيد دائن للعميل: أقل من ٥٠٠٠ رصيد يتخصم آليًا، و٥٠٠٠ وأكتر «رد مطلوب».
        const applied = Math.min(amount, r2(cur));
        const excess = r2(amount - applied);
        const r = db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,reference,note,received_by,idem_key) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(inv.invoice_no, now(), applied, inv.currency, payMethod, String((b && b.reference) || '').slice(0, 80) || null, String((b && b.note) || '').slice(0, 200) || null, u.username, idem);
        id = Number(r.lastInsertRowid);
        // 2026-12-19 (مراجعة أمنية — بند 6 + قرار محمد): دفعة الفاتورة بتتعمل قيد تحصيل في دفتر اليومية
        //   وتظهر في كشف الحساب — قبل كده كانت بتتسجل في invoice_payments وبس، والدفتر والكشف مش شايفينها.
        try {
          const _lg = D.insert('ledger', {
            date: now().slice(0, 10), type: 'تحصيل من عميل', party: inv.party_code, operation: inv.op_code || null,
            net: applied, currency: inv.currency, method: payMethod,
            ref_no: String((b && b.reference) || '').slice(0, 80) || null, pay_proof: 'مرجع',
            pay_by: u.name || u.username, pay_at: now().slice(0, 10), review: 'معتمد',
            is_test: Number(inv.is_test) ? 1 : 0,
            notes: ('دفعة على الفاتورة ' + inv.invoice_no + (excess > 0 ? ' — زيادة ' + excess + ' رصيد دائن' : '') + (b && b.note ? ' · ' + String(b.note).slice(0, 120) : '')).slice(0, 400),
          }, u.username);
          // ١ يناير ٢٠٢٧: كود القيد بيتحفظ على الدفعة — الإلغاء بيلاقي القيد بيه ويلغيه (زي payment_receipts.ledger_code).
          const _lgCode = String((_lg && (_lg.code || _lg)) || '');
          if (_lgCode) db.prepare('UPDATE invoice_payments SET ledger_code=? WHERE id=?').run(_lgCode, id);
          audit(u.username, 'invoice_payment_ledger', inv.invoice_no, { ledger: _lg, amount: applied });
        } catch (e) { try { audit(u.username, 'invoice_payment_ledger_fail', inv.invoice_no, { err: String(e && e.message || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'invoices.js:1066' });} throw e; }
        if (excess > 0) creditOut = addCredit({ party: inv.party_code, cur: inv.currency, amount: excess, source: 'دفعة زيادة', ref: inv.invoice_no, user: u, note: 'زيادة على المتبقي في ' + inv.invoice_no });
        const left = r2(cur - applied);
        if (left <= 0.005) db.prepare("UPDATE invoices SET status='مدفوعة' WHERE invoice_no=?").run(inv.invoice_no);
        else db.prepare("UPDATE invoices SET status='صادرة' WHERE invoice_no=? AND status='مدفوعة'").run(inv.invoice_no);
        audit(u.username, 'invoice_payment', inv.invoice_no, { amount, left, payment_id: id, idem_key: idem });
      }, 'immediate');
      try { D.bump(); } catch (e) { try { require('./procsafe').note('bump_failed', e, { where: 'invoices.js:702' }); } catch (x) { console.error('invoices: D.bump() فشل بعد حفظ الدفعة — الكاش ممكن يفضل قديم: ' + ((e && e.message) || e)); } }   // القيد الجديد يبان في الدفتر/الكشف فورًا (الذاكرة كانت بتحتفظ بالحركة القديمة)
    } catch (e) {
      if (e && e.code === 'OVERPAY') { send(res, 400, { error: e.message, code: 'OVERPAY', outstanding: e.outstanding }); return true; }
      if (e && /UNIQUE/i.test(String(e.message || '')) && idem) {
        const dup = db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=? AND idem_key=?').get(inv.invoice_no, idem);
        if (dup) { send(res, 200, { ok: true, duplicate: true, payment_id: Number(dup.id), invoice_no: inv.invoice_no, paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv) }); return true; }
      }
      throw e;
    }
    send(res, 200, { ok: true, payment_id: id, invoice_no: inv.invoice_no, paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv), credit: creditOut, credit_balance: creditOf(inv.party_code, inv.currency) });
    return true;
  }
  // 2026-12-17 (بند ٤): إلغاء دفعة — لا حذف أبدًا. سبب مكتوب + اعتماد من مستخدم آخر + سطر في action_log.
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
    if (open) throw bad('يوجد طلب إلغاء معلَّق على هذه الدفعة (# ' + open.id + ')');
    let vid = 0;
    D.tx(() => {   // 2026-12-17 (ملاحظة #٦): الطلب وسطر التدقيق في معاملة واحدة
      const r = db.prepare("INSERT INTO invoice_payment_voids(payment_id,invoice_no,reason,status,requested_by,requested_at) VALUES(?,?,?,'معلق',?,?)")
        .run(Number(pay.id), no, reason.slice(0, 500), u.username, now());
      vid = Number(r.lastInsertRowid);
      audit(u.username, 'invoice_payment_void_request', no, { payment_id: Number(pay.id), void_id: vid, amount: N(pay.amount), reason: reason.slice(0, 200) });
    }, 'immediate');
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
    if (!v) throw nf('لا يوجد طلب إلغاء معلَّق على هذه الدفعة');
    if (String(v.requested_by || '').toLowerCase() === String(u.username || '').toLowerCase()) throw forbid('الأربع عيون: من طلب الإلغاء ليس من يعتمده');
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
        // ١ يناير ٢٠٢٧ (عيب فلوس على برود): الإلغاء لازم يعكس قيد التحصيل اللي اتكتب وقت الدفعة —
        //   قبل كده القيد كان بيفضل حي: كشف حساب العميل يقول اتحصّل والفاتورة تقول مستحق.
        //   جوّه نفس المعاملة: لو القيد مش موجود أو الكتابة فشلت، الإلغاء كله بيرجع.
        const _lgr = paymentLedgerCode(pay, no);
        if (_lgr.ambiguous) throw bad('يوجد ' + _lgr.ambiguous + ' قيود في الدفتر تنطبق على دفعة الفاتورة ' + no + ' ومش عارف أختار — راجع الدفتر واربط القيد بالدفعة قبل الإلغاء');
        let ledgerOut = null;
        if (_lgr.code) {
          const _lrow = db.prepare("SELECT code, COALESCE(void,'') AS v FROM ledger WHERE code=?").get(_lgr.code);
          if (!_lrow) throw bad('قيد الدفعة (' + _lgr.code + ') مش موجود في دفتر اليومية — الإلغاء اتوقف عشان الكشف والفاتورة يفضلوا متطابقين');
          const _already = String(_lrow.v).trim() === 'نعم';
          if (!_already) db.prepare("UPDATE ledger SET void='نعم', notes=COALESCE(notes,'')||' — ملغى: '||? WHERE code=?").run(String(v.reason || '').slice(0, 300), _lgr.code);
          ledgerOut = { code: _lgr.code, already_void: _already, linked_now: !!_lgr.linked_now };
        } else {
          // دفعة قديمة قبل ما الدفتر يسجل تحصيلات الفواتير (قبل ١٩ ديسمبر ٢٠٢٦) — مفيش قيد يتلغي، وبنكتبها صريحة في السجل.
          ledgerOut = { code: null, no_ledger: true };
        }
        const left = outstandingOf(db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(no));
        db.prepare("UPDATE invoices SET status='صادرة' WHERE invoice_no=? AND status='مدفوعة'").run(no);
        // سطر سجل الحركة جوّه نفس المعاملة: لو مكاتبش، الإلغاء ما بيحصلش.
        db.prepare('INSERT INTO action_log (at,username,role,surface,action,entity,entity_id,item_code,before_json,after_json,detail,ok) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)')
          .run(now(), u.username, String((u && u.role) || ''), 'invoices', 'invoice_payment_void', 'invoice_payments', String(pay.id), no,
            JSON.stringify({ amount: N(pay.amount), received_by: pay.received_by || null, received_at: pay.at || null, ledger: ledgerOut.code }),
            JSON.stringify({ voided_at: now(), voided_by: u.username, outstanding: left, ledger: ledgerOut.code, ledger_void: !!ledgerOut.code }),
            'سبب الإلغاء: ' + String(v.reason || '').slice(0, 200) + (note ? ' | ملاحظة الاعتماد: ' + note : '') + (ledgerOut.code ? ' | القيد: ' + ledgerOut.code : ' | بدون قيد في الدفتر'));
        out = { voided_payment_id: Number(pay.id), amount: N(pay.amount), outstanding: left, void_id: v.id, ledger: ledgerOut };
      }
      audit(u.username, action === 'رفض' ? 'invoice_payment_void_reject' : 'invoice_payment_void_approve', no, { payment_id: Number(pay.id), void_id: v.id, amount: N(pay.amount), note: note, ledger: out && out.ledger ? out.ledger.code : null });
    }, 'immediate');
    // ١ يناير ٢٠٢٧: القيد بقى ملغي — لازم كاش الكومبيوت يتبدّل عشان كشف الحساب يبان فيه فورًا
    //   (نفس اللي مسار تسجيل الدفعة بيعمله). من غيره الكشف يفضل يعرض التحصيل الملغي لحد ما حاجة تانية تـbump.
    try { D.bump(); } catch (e) { try { require('./procsafe').note('bump_failed', e, { where: 'invoices.js:void_decide' }); } catch (x) { console.error('invoices: D.bump() فشل بعد اعتماد الإلغاء — الكشف ممكن يفضل قديم: ' + ((e && e.message) || e)); } }
    send(res, 200, Object.assign({ ok: true, status: action === 'رفض' ? 'مرفوض' : 'معتمد', void_id: v.id }, out || {}));
    return true;
  }
  if (p[1] && !p[2] && method === 'GET') {
    if (!canSee(u)) throw forbid('الفواتير للمحاسب والإدارة والتشغيل فقط');
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(decodeURIComponent(p[1]));
    if (!inv) throw nf('الفاتورة غير موجودة');
    send(res, 200, Object.assign({}, inv, {
      lines: db.prepare('SELECT * FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(inv.invoice_no),
      payments: db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=? ORDER BY id').all(inv.invoice_no),
      paid: paidOf(inv.invoice_no), outstanding: outstandingOf(inv), credit: creditCheck(inv.party_code, 0)
    }));
    return true;
  }
  // سقف الائتمان
  if (p[1] === 'limits') {
    if (!canSee(u)) throw forbid('سقوف الائتمان للمحاسب والإدارة فقط');
    if (method === 'GET') {
      send(res, 200, db.prepare('SELECT * FROM client_credit_limits ORDER BY party_code').all().map((l) => Object.assign({}, l, { outstanding: partyOutstanding(l.party_code) })));
      return true;
    }
    if (method === 'POST') {
      // 046 (قرار محمد 2026-12-22): مفيش ائتمان عملاء — إعداد السقوف اتشال.
      throw forbid('مفيش ائتمان عملاء في النظام (قرار 046) — سقوف الائتمان اتشالت. طرق السداد «آجل» بأيام بتتسجل على العميل كمعلومة بس.');
      if (!['admin', 'executive', 'acc_mgr', 'accountant'].includes(u.role)) throw forbid('تحديد سقف الائتمان للمحاسب والإدارة فقط');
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
    if (!canSee(u)) throw forbid('حالة الفاتورة الإلكترونية للإدارة فقط');
    const s = settings();
    const es = etaSettings(s);
    const liveReady = es.mode === 'live' && es.liveConfirmed && !es.dryRun;
    // ٢١ ديسمبر ٢٠٢٦ (بند خارجي ٢ و٣): حالة المفتاح في الرد نفسه — الشاشة بتقول «مش متاحة دلوقتي» بالسبب
    const _ext = require('./extgates');
    const _gate = _ext.state('ETA_INVOICE');
    const _rcpt = _ext.state('ETA_RECEIPT');
    send(res, 200, {
      eta_enabled: es.eta_enabled,
      available: _gate.available,
      message_ar: _gate.available ? '' : _gate.message_ar,
      message_en: _gate.available ? '' : _gate.message_en,
      receipt: { available: _rcpt.available, need_ar: _rcpt.need_ar, need_en: _rcpt.need_en, message_ar: _rcpt.available ? '' : _rcpt.message_ar, message_en: _rcpt.available ? '' : _rcpt.message_en },
      mode: es.mode,
      dry_run: es.dryRun,
      live_send_confirmed: es.liveConfirmed,
      effective: !es.eta_enabled ? 'off (eta_enabled=false)' : (liveReady ? 'live' : 'sandbox/dry-run'),
      client_id_present: !!(s.ETA_CLIENT_ID && String(s.ETA_CLIENT_ID).trim()),
      client_secret_present: !!(s.ETA_CLIENT_SECRET && String(s.ETA_CLIENT_SECRET).trim()),
      seller_trn_present: !!(s.ETA_SELLER_TRN && String(s.ETA_SELLER_TRN).trim()),
      signing_enabled: s.ETA_SIGNING_ENABLED === true,
      submissions: db.prepare('SELECT eta_status, COUNT(*) n FROM invoices GROUP BY eta_status').all(),
      note: liveReady
        ? 'الإرسال الحي للمصلحة مفعّل (eta_enabled + ETA_MODE=live + ETA_LIVE_SEND_CONFIRMED + ETA_DRY_RUN=false).'
        : (es.eta_enabled
          ? 'بند 465 (وضع sandbox): بيبني ويتحقق من كل فاتورة ويسجلها في audit (eta_dry_run) من غير أي إرسال فعلي للمصلحة — مفيش شبكة خالص في الوضع ده.'
          : 'ETA معطل بالكامل (eta_enabled=false) — مفيش أي بناء ولا تسجيل.'),
    });
    return true;
  }
  return false;
}

// ============================================================================
// بند ٣٧٦ — فاتورة لكل نقلة في ٤٨ ساعة من البوليصة وإثبات التسليم.
//   اللي بيتولّد هنا: **مسودة** فاتورة (status = «مسودة»)، مفيش إرسال ولا مطالبة ولا دفع تلقائي لأي حد.
//   شرط التوليد: النقلة منتهية (_fin) + إثبات تسليم مرفوع (_pod) + بوليصة سارية (_bol) + مفيش فاتورة شغالة عليها.
//   الميعاد: ٤٨ ساعة من تاريخ التسليم (delivery_date)؛ اللي عدّى الميعاد بيظهر late:true في الطابور.
//   إصدار المسودة (تحويلها لفاتورة صادرة) فعل ستاف عنده صلاحية الفواتير — مش تلقائي.
// ============================================================================
const AUTO_WINDOW_HOURS = 48;
const AUTO_DRAFT_PREFIX = 'DRAFT-';
// عمود «متولدة تلقائيًا» على جدول الفواتير (ترحيل خفيف)
// 2026-12-18 (حارس البلع): الكتابة هنا لا تُبلع. لو فشلت الترقية والعمود لسه ناقص فعلًا → الخطأ يطلع؛
// ولو العمود موجود (فشل عابر)، الخطأ يتسجل ويكمل التحميل. مفيش تغيير في منطق الفاتورة.
try {
  if (!db.prepare('PRAGMA table_info(invoices)').all().map((c) => c.name).includes('auto_generated')) db.exec('ALTER TABLE invoices ADD COLUMN auto_generated INTEGER DEFAULT 0');
} catch (e) {
  let present = false;
  try { present = db.prepare('PRAGMA table_info(invoices)').all().map((c) => c.name).includes('auto_generated'); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'invoices.js:1230' }); present = false; }
  try { require('./procsafe').note('invoices_auto_generated_migrate', e, { where: 'invoices.js:771', column_present: present }); } catch (x) { console.error('invoices migrate log fail: ' + String((x && x.message) || x)); }
  if (!present) throw e;
}

function ymdOf(v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }

// طابور النقلات اللي مستحقة فاتورة (قراءة وحساب بس — مفيش كتابة)
function autoCandidates(opts) {
  const nowMs = (opts && opts.now) || Date.now();
  let c = null; try { c = require('./compute').computeAll(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:1240' }); require('./moneyfail').throwMoney('invoices.js:871', e); }   // كان c = null: طابور الفواتير المستحقة يبان فاضي
  const ops = (c && c.R && c.R.operations) || [];
  const invoiced = new Set(db.prepare("SELECT DISTINCT op_code FROM invoices WHERE op_code IS NOT NULL AND COALESCE(status,'')<>'ملغاة'").all().map((r) => r.op_code));
  const drafts = new Set(db.prepare("SELECT op_code FROM invoices WHERE status='مسودة' AND op_code IS NOT NULL").all().map((r) => r.op_code));
  const out = [];
  for (const o of ops) {
    if (!o || !o.code) continue;
    if (String(o.status || '') === 'ملغاة') continue;
    if (require('./db').isTestVal(o.is_test)) continue;   // ٢٨ ديسمبر ٢٠٢٦: العمود نوعه TEXT وبيخزّن '0.0' — والنص ده truthy في JS، فالنقلة الحقيقية كانت بتتشال من الطابور
    if (!o._fin) continue;                       // لسه ما خلصتش
    if (!o._pod) continue;                       // مفيش إثبات تسليم
    if (!o._bol) continue;                       // مفيش بوليصة سارية
    if (invoiced.has(o.code)) continue;          // عليها فاتورة بالفعل (صادرة/مدفوعة/مسودة)
    const d = ymdOf(o.delivery_date);
    const t0 = d ? Date.parse(d + 'T00:00:00Z') : null;
    const deadline = t0 != null ? t0 + AUTO_WINDOW_HOURS * 3600e3 : null;
    out.push({
      op_code: o.code, client: o.client || null, client_name: o.client_name || null,
      delivery_date: d || null, deadline: deadline ? new Date(deadline).toISOString() : null,
      hours_since_delivery: t0 != null ? Math.round((nowMs - t0) / 3600e3) : null,
      late: deadline != null ? nowMs > deadline : false,
      draft_exists: drafts.has(o.code),
      client_price: o.client_price != null ? r2(N(o.client_price)) : null,
      currency: o.c_cur || 'جنيه',
    });
  }
  return out.sort((a, b) => String(a.delivery_date || '').localeCompare(String(b.delivery_date || '')) || String(a.op_code).localeCompare(String(b.op_code)));
}

// توليد مسودة فاتورة لنقلة واحدة. بيرجع {skipped} لو مش مستحقة أو عليها فاتورة.
function createDraftFromOp({ opCode, user, notes }) {
  const o = computedOp(opCode);
  if (!o) { const e = new Error('النقلة غير موجودة أو غير محسوبة'); e.status = 404; throw e; }
  if (!o._fin || !o._pod || !o._bol) return { skipped: true, reason: 'not_delivered_with_bol_pod', op_code: opCode };
  const existing = db.prepare("SELECT invoice_no,status FROM invoices WHERE op_code=? AND COALESCE(status,'')<>'ملغاة' ORDER BY id DESC LIMIT 1").get(opCode);
  if (existing) return { skipped: true, reason: 'already_invoiced', op_code: opCode, invoice_no: existing.invoice_no, status: existing.status };
  const { currency, subtotal, lines } = linesFor(o);
  if (!lines.length || subtotal <= 0) return { skipped: true, reason: 'no_client_amount', op_code: opCode };
  const serviceCode = String(o.c_calc || o.calc || 'trip_lump').trim() || 'trip_lump';
  const vb = vatBaseFor(serviceCode);
  const vatBase = vb.set ? vb.base : 'undetermined';
  const vatRate = _vatRateOrRefuse(o);
  const vatAmount = vatOf(o, vb, subtotal).amount;
  const total = r2(subtotal + vatAmount);
  require('./vatguard').assertTotal({ base: subtotal, vat: vatAmount, total: total, on: vatOf(o, vb, subtotal).applies, where: 'فاتورة العميل ' + opCode });   // VAT-NO-HIDDEN-ANYWHERE
  const issue = now().slice(0, 10);
  const invNo = AUTO_DRAFT_PREFIX + opCode;
  D.tx(() => {
    db.prepare(`INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,subtotal,vat_rate,vat_amount,total,status,notes,is_test,eta_status,vat_base,created_by,created_at,service_code,auto_generated)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`).run(invNo, opCode, o.client || null, o.client_name || null, issue, null, currency,
      subtotal, vatRate, vatAmount, total, 'مسودة', notes || ('مسودة آلية: نقلة اتسلمت ' + (ymdOf(o.delivery_date) || '') + ' ببوليصة وإثبات تسليم'), _isTestOp(o), 'not_sent', vatBase, (user && user.username) || 'system', now(), serviceCode);
    let n = 0;
    for (const l of lines) { n += 1; db.prepare('INSERT INTO invoice_lines(invoice_no,line_no,description,qty,unit,unit_price,line_total) VALUES(?,?,?,?,?,?,?)').run(invNo, n, l.description, l.qty, l.unit, l.unit_price, l.line_total); }
    audit((user && user.username) || 'system', 'invoice_draft_auto', invNo, { op_code: opCode, total, service_code: serviceCode, vat_base: vatBase, delivery_date: ymdOf(o.delivery_date) || null });
  }, 'immediate');
  return { invoice_no: invNo, op_code: opCode, total, draft: true, status: 'مسودة' };
}

// توليد المسودات لطابور المستحق (بحد أقصى limit في النداء الواحدة)
function autoGenerateDrafts({ user, limit } = {}) {
  const max = Math.max(1, Math.min(200, Number(limit) || 50));
  const queue = autoCandidates().filter((x) => !x.draft_exists);
  const done = [], skipped = [];
  for (const q of queue.slice(0, max)) {
    try { const r = createDraftFromOp({ opCode: q.op_code, user }); if (r && r.skipped) skipped.push(r); else done.push(r); }
    catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'invoices.js:1305' }); skipped.push({ op_code: q.op_code, reason: 'error', message: String((e && e.message) || e).slice(0, 160) }); }
  }
  return { generated: done, skipped, remaining: Math.max(0, queue.length - done.length - skipped.length) };
}

// إصدار مسودة (تحويلها لفاتورة صادرة): نفس شروط createFromOp — طريقة دفع معروفة وسقف ائتمان.
function issueDraft({ opCode, dueDays, user, notes }) {
  const o = computedOp(opCode);
  if (!o) { const e = new Error('النقلة غير موجودة أو غير محسوبة'); e.status = 404; throw e; }
  const d = db.prepare("SELECT * FROM invoices WHERE op_code=? AND status='مسودة' ORDER BY id DESC LIMIT 1").get(opCode);
  if (!d) { const e = new Error('مفيش مسودة فاتورة للنقلة ' + opCode); e.status = 404; throw e; }
  const { currency, subtotal, lines } = linesFor(o);
  if (!lines.length || subtotal <= 0) { const e = new Error('النقلة ليس فيها مبلغ عميل محسوب'); e.status = 400; throw e; }
  { const _AP2 = require('./approve');
    if (!_AP2.isApproved(o)) { const e = new Error('سعر النقلة لسه بانتظار الموافقة الإدارية — الفاتورة مش بتطلع على سعر غير معتمد.'); e.status = 400; e.code = 'INVOICE_PRICE_NOT_APPROVED'; throw e; } }
  const terms = payTermsOf(o);
  if (terms === 'unknown') { const e = new Error('طريقة الدفع غير مسجَّلة على النقلة ولا على العميل — حدّدها قبل الإصدار.'); e.status = 400; throw e; }
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٨:٢٩م): نفس البوابة على مسار إصدار المسودة — تعريف واحد.
  const cr = creditGateOrThrow(user, o.client, terms, subtotal, opCode || '');
  const serviceCode = String(o.c_calc || o.calc || 'trip_lump').trim() || 'trip_lump';
  const vb = vatBaseFor(serviceCode);
  const vatBase = vb.set ? vb.base : 'undetermined';
  const vatRate = _vatRateOrRefuse(o);
  const vatAmount = vatOf(o, vb, subtotal).amount;
  const total = r2(subtotal + vatAmount);
  require('./vatguard').assertTotal({ base: subtotal, vat: vatAmount, total: total, on: vatOf(o, vb, subtotal).applies, where: 'فاتورة العميل ' + opCode });   // VAT-NO-HIDDEN-ANYWHERE
  const issue = now().slice(0, 10);
  const due = dueDays != null && dueDays !== '' ? require('./dzday').addDays(require('./dzday').today(), N(dueDays)) : null;
  let invNo = null;
  D.tx(() => {
    invNo = nextNo('INV-' + issue.slice(0, 4) + '-', 'inv-' + issue.slice(0, 4));
    db.prepare('UPDATE invoices SET invoice_no=?,issue_date=?,due_date=?,currency=?,subtotal=?,vat_rate=?,vat_amount=?,total=?,status=?,notes=?,vat_base=?,service_code=?,created_by=? WHERE id=?')
      .run(invNo, issue, due, currency, subtotal, vatRate, vatAmount, total, 'صادرة', notes || d.notes || null, vatBase, serviceCode, (user && user.username) || null, d.id);
    db.prepare('UPDATE invoice_lines SET invoice_no=? WHERE invoice_no=?').run(invNo, d.invoice_no);
    audit((user && user.username) || 'system', 'invoice_issue', invNo, { op_code: opCode, total, service_code: serviceCode, vat_base: vatBase, from_draft: d.invoice_no });
  }, 'immediate');
  return { invoice_no: invNo, credit: cr, issued_from_draft: d.invoice_no };
}

module.exports = { partyMoneyBlock, assertMoneyAllowed, isCheque, collectCheque, EXPENSE_PENDING_NOTE, customerExpenses, invoiceFingerprint, confirmExpense, dwellInvoiceOn, dwellSystemOf, dwellInvoiceLine, creditGateOrThrow, adminRateFor, route, createFromOp, creditCheck, paidOf, outstandingOf, integrity, CREDIT_WARN, creditOf, addCredit, useCredit, CREDIT_REFUND_MIN, ensureClientCredits,
  AUTO_WINDOW_HOURS, autoCandidates, createDraftFromOp, autoGenerateDrafts, issueDraft, etaBuyerFromParty, linesFor,  route, createFromOp, creditCheck, paidOf, outstandingOf, integrity, CREDIT_WARN, creditOf, addCredit, useCredit, CREDIT_REFUND_MIN, ensureClientCredits,
  AUTO_WINDOW_HOURS, autoCandidates, createDraftFromOp, autoGenerateDrafts, issueDraft, etaBuyerFromParty };   // UJ-DEP-23: نوع المشتري (فرد=P / غير كده=B) متاح للاختبار والاستخدام
