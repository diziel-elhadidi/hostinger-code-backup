'use strict';
// credit-requested.js — «الآجل اللي العميل بيطلبه» (٢٥ ديسمبر ٢٠٢٦)
// مواصفات محمد (١١:٠٤م و١١:٠٧م، عبر main) ستة أسطر:
//   ١) العميل الموثوق: سجل تجاري + بطاقة ضريبية موثّقين · ٣ نقلات على الأقل اتدفعت في ميعادها · أو استثناء من محمد/مصرّح له.
//      ولازم حد ائتماني متسجل بصف في «الأوامر» وموافقة محمد في العمود H. العميل اللي مش موثوق مايشوفش خيار الآجل.
//   ٢) موافقة المورد: فلتر «بيقبل تأخير الفلوس» · الطلب مايوصلش غير لموردين الفلتر · المورد يشوف الأيام والمبلغ قبل الموافقة ·
//      يوافق بزرار في تطبيقه · الموافقة تتسجل بالاسم والوقت.
//   ٣) المستخلص: كشف دوري (أسبوعي/شهري حسب الإعداد) بالنقلات المنفذة في الفترة ومبالغها وخصوماتها وصافيها ·
//      العميل يعتمده · ومن يوم الاعتماد بيتحسب ميعاد الدفع.
//   ٤) الغرامة: نسبة من الإعدادات ÷ ٣٠ × عدد أيام التأخير، على المبلغ المتأخر بس (قرار محمد ١١:٠٥م — مش شهر كامل ومش تقريب لشهر) ·
//      تتوزع على قد الفلوس اللي اتأخرت: المورد بنصيبه، والباقي لديزل والوكيل · سلّم التحصيل ٣/٧/١٥/٣٠.
//   ٥) لو العميل مادفعش: المورد شايل الخطر على نصيبه وديزل مابتدفعش من جيبها · إيقاف الخدمة بعد المدة في الإعداد ·
//      الإجراء القانوني بموافقة محمد بس · أي فلوس تتحصل بتتوزع بنسب كل واحد · المورد يشوف الشرط ده قبل ما يوافق.
//   ٦) السقف: أقصى مبلغ = الحد الائتماني المعتمد، والآجل المفتوح كله مايعدّيهوش · أقصى مدة من الإعداد (٦٠ يوم افتراضي).
// كل رقم في الملف ده بيتقري من إعدادات `credit_requested` (meta.DEFAULT_SETTINGS) — مفيش رقم حاكم مكتوب هنا.
const D = require('./db');
const C = require('./compute');
const M = require('./meta');

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (n) => Math.round((N(n) + Number.EPSILON) * 100) / 100;
const day = (v) => String(v || '').slice(0, 10);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(day(v));
const daysBetween = (a, b) => { const x = Date.parse(day(a) + 'T00:00:00Z'), y = Date.parse(day(b) + 'T00:00:00Z'); if (!Number.isFinite(x) || !Number.isFinite(y)) return null; return Math.floor((y - x) / 864e5); };
const addDays = (d, n) => new Date(Date.parse(day(d) + 'T00:00:00Z') + N(n) * 864e5).toISOString().slice(0, 10);
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

// ---------- الجداول (ensure زي credit-holds: أي قاعدة موجودة تاخدها من غير هجرة) ----------
function ensure() {
  D.db.exec(`
CREATE TABLE IF NOT EXISTS cr_supplier_prefs (
  party TEXT PRIMARY KEY, accepts_delay INTEGER NOT NULL DEFAULT 0, updated_by TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS cr_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, client TEXT NOT NULL, client_name TEXT,
  amount REAL NOT NULL DEFAULT 0, currency TEXT, days INTEGER NOT NULL DEFAULT 0, limit_snapshot REAL,
  status TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, decided_at TEXT, note TEXT, statement TEXT
);
CREATE INDEX IF NOT EXISTS cr_requests_client ON cr_requests(client, id);
CREATE TABLE IF NOT EXISTS cr_request_suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, request TEXT NOT NULL, supplier TEXT NOT NULL, supplier_name TEXT,
  days INTEGER NOT NULL DEFAULT 0, amount REAL NOT NULL DEFAULT 0, status TEXT NOT NULL,
  decided_by TEXT, decided_at TEXT, risk_ack INTEGER NOT NULL DEFAULT 0, terms_version TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS cr_req_sup ON cr_request_suppliers(request, supplier);
CREATE TABLE IF NOT EXISTS cr_statements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, client TEXT NOT NULL, client_name TEXT,
  cycle TEXT, period_from TEXT, period_to TEXT, gross REAL NOT NULL DEFAULT 0, deductions REAL NOT NULL DEFAULT 0,
  net REAL NOT NULL DEFAULT 0, currency TEXT, status TEXT NOT NULL, request TEXT,
  created_by TEXT, created_at TEXT NOT NULL, approved_by TEXT, approved_at TEXT, due_date TEXT, credit_days INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS cr_statements_client ON cr_statements(client, id);
CREATE TABLE IF NOT EXISTS cr_statement_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT, statement TEXT NOT NULL, operation TEXT, op_date TEXT,
  amount REAL NOT NULL DEFAULT 0, deduction REAL NOT NULL DEFAULT 0, net REAL NOT NULL DEFAULT 0,
  price REAL DEFAULT 0, service REAL DEFAULT 0, admin_fee REAL DEFAULT 0, detention REAL DEFAULT 0,
  road REAL DEFAULT 0, other_costs REAL DEFAULT 0, bol_fee REAL DEFAULT 0, transfer_fee REAL DEFAULT 0,
  tax REAL DEFAULT 0, total REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS cr_lines_stmt ON cr_statement_lines(statement);
CREATE TABLE IF NOT EXISTS cr_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, statement TEXT, request TEXT, kind TEXT NOT NULL,
  amount REAL, days INTEGER, at TEXT NOT NULL, by TEXT, detail TEXT
);
CREATE INDEX IF NOT EXISTS cr_events_stmt ON cr_events(statement, id);
CREATE TABLE IF NOT EXISTS cr_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, kind TEXT NOT NULL, amount REAL,
  sheet_row TEXT, by TEXT, at TEXT NOT NULL, note TEXT
);
CREATE INDEX IF NOT EXISTS cr_approvals_client ON cr_approvals(client, kind, id);
`);
}
function exists() { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='cr_requests'").get(); }
function ready() { if (!exists()) ensure(); try { notePenaltyTaxDecision(); } catch (e) { } }

// قرار محمد ١١:٤٢م: الغرامة من غير ضريبة «لحد ما المحاسب يقول غير كده» — القرار بيتسجّل عند الحسابات مرة واحدة
// على كل قاعدة، ومش بينفّذ حاجة: لو المحاسب قال تتحسب، بتتضاف نسبة في الإعدادات مش في الكود.
function notePenaltyTaxDecision() {
  const S = D.getSettings() || {};
  if (S.cr_penalty_tax_decision) return;
  const due = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  require('./decisions').save({
    dept: 'accountant', subject: 'الآجل المطلوب — الغرامة', kind: 'اعتماد معالجة محاسبية',
    title: 'الغرامة محسوبة من غير ضريبة — هل عليها ضريبة؟',
    details: 'قرار محمد ٢٥ ديسمبر ٢٠٢٦: الغرامة = نسبة الشهر ÷ ٣٠ × أيام التأخير، على المبلغ المتأخر بس، ومن غير ضريبة على الغرامة. لو المحاسب قال إن الضريبة تتحسب على الغرامة، المطلوب نسبة ضريبة على الغرامة في الإعدادات (مش رقم في الكود) وتعديل معادلة penaltyAmount.',
    status: 'مسودة', owner: 'المحاسب', due_on: due,
  }, 'system', (m) => { throw new Error(m); });
  D.setSetting('cr_penalty_tax_decision', due);
}

// ---------- الإعدادات: كل رقم من هنا ----------
function cfg() {
  const base = (M.DEFAULT_SETTINGS && M.DEFAULT_SETTINGS.credit_requested) || {};
  let s = {};
  try { s = (D.getSettings() || {}).credit_requested || {}; } catch (e) { s = {}; }
  const num = (k) => { const v = Number(s[k]); return Number.isFinite(v) && v >= 0 ? v : Number(base[k]) || 0; };
  const bool = (k) => (s[k] == null ? base[k] !== false : !(s[k] === false || s[k] === 'false' || s[k] === 0 || s[k] === '0'));
  const ladder = Array.isArray(s.ladder_days) && s.ladder_days.length ? s.ladder_days.map(Number).filter((x) => x > 0) : (base.ladder_days || []).slice();
  return {
    min_on_time_trips: num('min_on_time_trips'),
    require_commercial_reg: bool('require_commercial_reg'),
    require_tax_card: bool('require_tax_card'),
    penalty_pct_per_month: num('penalty_pct_per_month'),
    penalty_days_base: num('penalty_days_base'),
    supplier_share_pct: num('supplier_share_pct'),
    agent_share_pct: num('agent_share_pct'),
    statement_cycle: String(s.statement_cycle || base.statement_cycle || 'monthly'),
    max_days: num('max_days'),
    stop_service_days: num('stop_service_days'),
    ladder_days: ladder.sort((a, b) => a - b),
    // بنود المستخلص (قرار محمد ٢٥ ديسمبر ١١:٤٢م): كل رقم من الإعدادات — مفيش ثابت في الكود.
    service_fee_per_truck: num('service_fee_per_truck'),
    cash_transfer_fee_pct: num('cash_transfer_fee_pct'),
    // قرار محمد ٢٥ ديسمبر (١١:١٨م، عبر main): الإجراء القانوني لـ id ٣ و١٥٩ بس — الدور التنفيذي لوحده مش كفاية.
    legal_action_authorized: (Array.isArray(s.legal_action_authorized) && s.legal_action_authorized.length ? s.legal_action_authorized : (base.legal_action_authorized || [])).map(Number).filter((x) => x > 0),
  };
}

// ---------- (١) العميل الموثوق ----------
function partyOf(code) { try { return D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function lastApproval(client, kind) {
  try { return D.db.prepare('SELECT * FROM cr_approvals WHERE client=? AND kind=? ORDER BY id DESC LIMIT 1').get(String(client || ''), kind) || null; } catch (e) { return null; }
}

// النقلات اللي اتدفعت في ميعادها: لكل نقلة عليها فاتورة، مجموع الإيصالات المعتمدة **قبل أو يوم** ميعاد السداد يغطي إجمالي الفاتورة.
function onTimeTrips(client) {
  const c = String(client || '');
  let rows = [];
  try {
    rows = D.db.prepare(`SELECT i.op_code AS op, i.total, i.due_date,
        (SELECT COALESCE(SUM(r.amount),0) FROM payment_receipts r
          WHERE r.operation=i.op_code AND r.status='approved' AND substr(r.received_at,1,10) <= substr(i.due_date,1,10)) AS paid_on_time
      FROM invoices i
      WHERE i.party_code=? AND COALESCE(i.op_code,'')<>'' AND COALESCE(i.due_date,'')<>'' AND i.status<>'ملغاة'`).all(c);
  } catch (e) { rows = []; }
  const seen = new Set();
  let count = 0;
  for (const r of rows) {
    if (seen.has(r.op)) continue;
    if (N(r.total) > 0 && N(r.paid_on_time) + 0.009 >= N(r.total)) { seen.add(r.op); count++; }
  }
  return count;
}

// الآجل المفتوح للعميل: طلبات لسه مفتوحة + مستخلصات معتمدة لسه عليها فلوس
function openCredit(client) {
  ready();
  const c = String(client || '');
  let reqs = 0, stmts = 0;
  try { reqs = N(D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM cr_requests WHERE client=? AND status IN ('مستني الموردين','موافق','مفتوح')").get(c).s); } catch (e) { reqs = 0; }
  try {
    const rows = D.db.prepare("SELECT code, net FROM cr_statements WHERE client=? AND status='معتمد'").all(c);
    for (const r of rows) {
      let paid = 0;
      try { paid = N(D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM cr_events WHERE statement=? AND kind='collect'").get(r.code).s); } catch (e) { paid = 0; }
      stmts += Math.max(0, N(r.net) - paid);
    }
  } catch (e) { stmts = 0; }
  return r2(reqs + stmts);
}

// التقييم الكامل: بيرجّع الأسباب بنص واضح، مش بوليان صامت
function eligibility(client) {
  ready();
  const c = cfg();
  const p = partyOf(client);
  const out = { client: String(client || ''), name: p ? (p.name || p.code) : null, eligible: false, reasons: [], credit_available: false,
    docs: { commercial_reg: '', tax_card: '', ok: false }, on_time_trips: 0, min_on_time_trips: c.min_on_time_trips,
    limit: 0, limit_approved: false, limit_approval: null, exception: null, open_credit: 0, headroom: 0,
    max_days: c.max_days, currency: M.BASE_CUR || 'جنيه', cfg: c };
  if (!p) { out.reasons.push('العميل مش موجود في الحسابات'); return out; }
  out.docs.commercial_reg = String(p.commercial_reg || '').trim();
  out.docs.tax_card = String(p.tax_no || '').trim();
  const crOk = !c.require_commercial_reg || !!out.docs.commercial_reg;
  const taxOk = !c.require_tax_card || !!out.docs.tax_card;
  out.docs.ok = crOk && taxOk;
  out.on_time_trips = onTimeTrips(client);
  out.limit = r2(p.credit_limit);
  const lim = lastApproval(client, 'limit');
  out.limit_approval = lim ? { by: lim.by, at: lim.at, amount: N(lim.amount), sheet_row: lim.sheet_row || null } : null;
  // الحد المعتمد = نفس الرقم المسجل على العميل + صف «الأوامر» اللي محمد وافق عليه في العمود H
  out.limit_approved = !!(lim && out.limit > 0 && N(lim.amount) === out.limit && String(lim.sheet_row || '').trim());
  const ex = lastApproval(client, 'exception');
  out.exception = ex ? { by: ex.by, at: ex.at, note: ex.note || null } : null;
  out.open_credit = openCredit(client);
  out.headroom = r2(Math.max(0, out.limit - out.open_credit));

  if (!out.docs.ok) out.reasons.push('سجل تجاري وبطاقة ضريبية موثّقين مطلوبين' + (out.docs.commercial_reg ? '' : ' — السجل التجاري ناقص') + (out.docs.tax_card ? '' : ' — البطاقة الضريبية ناقصة'));
  if (out.on_time_trips < c.min_on_time_trips) out.reasons.push('نقلات مدفوعة في ميعادها ' + out.on_time_trips + ' من ' + c.min_on_time_trips);
  if (!out.limit_approved) out.reasons.push(out.limit > 0 ? 'الحد ' + out.limit + ' مش معتمد بصف في «الأوامر» وموافقة في العمود H' : 'مفيش حد ائتماني معتمد');
  out.eligible = !!(out.exception || (out.docs.ok && out.on_time_trips >= c.min_on_time_trips && out.limit_approved));
  out.credit_available = out.eligible && out.headroom > 0;
  if (out.eligible && out.headroom <= 0) out.reasons.push('الآجل المفتوح ' + out.open_credit + ' وصل الحد المعتمد ' + out.limit);
  return out;
}

// ---------- (٢) فلتر المورد + الطلبات + الموافقة ----------
function supplierAccepts(supplier) {
  ready();
  try { const r = D.db.prepare('SELECT accepts_delay FROM cr_supplier_prefs WHERE party=?').get(String(supplier || '')); return !!(r && N(r.accepts_delay)); } catch (e) { return false; }
}
function setSupplierPref(supplier, accepts, actor) {
  ready();
  const p = partyOf(supplier);
  if (!p) throw fail(404, 'المورد ' + supplier + ' مش موجود في الحسابات');
  const at = D.now();
  D.db.prepare('INSERT INTO cr_supplier_prefs(party,accepts_delay,updated_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(party) DO UPDATE SET accepts_delay=excluded.accepts_delay, updated_by=excluded.updated_by, updated_at=excluded.updated_at')
    .run(String(supplier), accepts ? 1 : 0, actor || null, at);
  D.audit(actor || 'system', accepts ? 'cr_supplier_accepts_delay' : 'cr_supplier_no_delay', 'parties', String(supplier), { at });
  return { supplier: String(supplier), accepts_delay: !!accepts, at };
}
// الموردين اللي عندهم الفلتر بس — دول اللي الطلب بيوصلهم
function dispatchList() {
  ready();
  try {
    return D.db.prepare(`SELECT f.party AS code, COALESCE(p.name, f.party) AS name FROM cr_supplier_prefs f
      LEFT JOIN parties p ON p.code=f.party WHERE f.accepts_delay=1 AND COALESCE(p.is_archived,0)=0 ORDER BY f.party`).all();
  } catch (e) { return []; }
}
// نص الشرط اللي المورد لازم يشوفه قبل ما يوافق (بند ٥) — نسخة واحدة موحّدة
const TERMS_VERSION = 'cr-risk-v1';
function supplierTerms() {
  const c = cfg();
  return {
    version: TERMS_VERSION,
    text_ar: 'لو العميل مادفعش: إنت (المورد) شايل الخطر على نصيبك من المبلغ — ديزل مابتدفعش من جيبها. ديزل بتتابع التحصيل بسلّم ' + c.ladder_days.join(' / ') + ' يوم، وبتوقف الخدمة بعد ' + c.stop_service_days + ' يوم. الإجراء القانوني بموافقة محمد بس. أي فلوس تتحصل بتتوزع بنسب كل واحد (' + c.supplier_share_pct + '٪ ليك).',
    text_en: 'If the client does not pay: you (the supplier) bear the risk on your share — Diziel does not pay from its own pocket. Diziel follows collection on the ' + c.ladder_days.join('/') + '-day ladder and stops service after ' + c.stop_service_days + ' days. Legal action only with Mohamed\'s approval. Any money collected is distributed by each party\'s share (' + c.supplier_share_pct + '% to you).',
    supplier_share_pct: c.supplier_share_pct, ladder_days: c.ladder_days, stop_service_days: c.stop_service_days,
  };
}

function nextCode(prefix, table) {
  let n = 1;
  try { n = N(D.db.prepare('SELECT COALESCE(MAX(id),0)+1 AS n FROM ' + table).get().n) || 1; } catch (e) { n = 1; }
  return prefix + '-' + String(n).padStart(5, '0');
}

function createRequest(input, actor) {
  ready();
  const c = cfg();
  const client = String((input && input.client) || '').trim();
  const amount = r2(input && input.amount);
  const days = Math.trunc(N(input && input.days));
  const el = eligibility(client);
  if (!el.eligible) throw fail(403, 'العميل مش موثوق للآجل: ' + el.reasons.join(' · '), 'CR_NOT_TRUSTED');
  if (!(amount > 0)) throw fail(400, 'المبلغ لازم يكون أكبر من صفر', 'CR_AMOUNT');
  if (!(days >= 1)) throw fail(400, 'عدد أيام الآجل مطلوب', 'CR_DAYS');
  if (days > c.max_days) throw fail(422, 'أقصى مدة آجل ' + c.max_days + ' يوم (من الإعدادات)', 'CR_MAX_DAYS');
  const open = openCredit(client);
  if (r2(open + amount) > el.limit + 0.009) throw fail(422, 'الآجل المفتوح ' + open + ' + المبلغ ' + amount + ' يعدّي الحد المعتمد ' + el.limit, 'CR_OVER_CAP');
  const at = D.now();
  const code = nextCode('CRQ', 'cr_requests');
  const suppliers = dispatchList();
  if (!suppliers.length) throw fail(422, 'مفيش مورد أو وكيل مفعّل «بيقبل تأخير الفلوس» — الطلب مش هيوصل لحد', 'CR_NO_SUPPLIERS');
  D.db.prepare('INSERT INTO cr_requests(code,client,client_name,amount,currency,days,limit_snapshot,status,created_by,created_at,note) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, client, el.name || client, amount, String((input && input.currency) || el.currency || ''), days, el.limit, 'مستني الموردين', actor || null, at, String((input && input.note) || '') || null);
  const terms = supplierTerms();
  const ins = D.db.prepare('INSERT INTO cr_request_suppliers(request,supplier,supplier_name,days,amount,status,risk_ack,terms_version) VALUES(?,?,?,?,?,?,?,?)');
  for (const s of suppliers) ins.run(code, s.code, s.name, days, amount, 'مستني', 0, terms.version);
  D.audit(actor || 'system', 'cr_request_created', 'cr_requests', code, { client, amount, days, suppliers: suppliers.map((x) => x.code) });
  return { code, client, amount, days, limit: el.limit, open_credit_before: open, headroom_after: r2(el.limit - open - amount), dispatched: suppliers, terms };
}

function requestOf(code) { ready(); try { return D.db.prepare('SELECT * FROM cr_requests WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function supplierRows(code) { ready(); try { return D.db.prepare('SELECT * FROM cr_request_suppliers WHERE request=? ORDER BY id').all(String(code || '')); } catch (e) { return []; } }

// موافقة المورد — بالاسم والوقت، ومش بتتم غير بعد ما يشوف الشرط (risk_ack)
function consent(code, supplier, decision, opts, actor) {
  ready();
  const req = requestOf(code);
  if (!req) throw fail(404, 'الطلب ' + code + ' مش موجود');
  const row = D.db.prepare('SELECT * FROM cr_request_suppliers WHERE request=? AND supplier=?').get(String(code), String(supplier || ''));
  if (!row) throw fail(404, 'الطلب ماوصلش للمورد ' + supplier + ' — مش من موردين الفلتر');
  const d = String(decision || '');
  if (!['موافق', 'رافض'].includes(d)) throw fail(400, 'القرار لازم يكون «موافق» أو «رافض»');
  if (d === 'موافق' && !(opts && (opts.risk_ack === true || opts.risk_ack === 1 || opts.risk_ack === '1'))) throw fail(422, 'الموافقة محتاجة تأكيد إنك شفت شرط الخطر (risk_ack)', 'CR_RISK_ACK');
  const at = D.now();
  const name = String((opts && opts.name) || '').trim() || (actor || '');
  D.db.prepare('UPDATE cr_request_suppliers SET status=?, decided_by=?, decided_at=?, risk_ack=?, terms_version=? WHERE id=?')
    .run(d, name, at, d === 'موافق' ? 1 : 0, supplierTerms().version, row.id);
  const rows = supplierRows(code);
  let status = 'مستني الموردين';
  if (rows.some((r) => r.status === 'رافض')) status = 'مرفوض';
  else if (rows.length && rows.every((r) => r.status === 'موافق')) status = 'موافق';
  D.db.prepare('UPDATE cr_requests SET status=?, decided_at=? WHERE code=?').run(status, at, code);
  D.audit(name || actor || 'system', d === 'موافق' ? 'cr_supplier_approved' : 'cr_supplier_refused', 'cr_requests', code, { supplier: String(supplier), at, days: row.days, amount: row.amount, terms_version: supplierTerms().version });
  return { request: code, supplier: String(supplier), status: d, decided_by: name, decided_at: at, request_status: status };
}

// ---------- (٣) المستخلص ----------
// بنود كل نقلة من فاتورتها (قرار محمد ٢٥ ديسمبر ١١:٤٢م): السعر · الخدمة · الإداري · البياتة (بعد اعتماد الأدمن) ·
// الطريق والأخرى · البوليصة الورق (لو اتطلبت) · تحويل إيزي كاش (لو اتدفع بيها) · الضريبة (من الفاتورة) · الخصومات.
// الأرقام كلها من إعدادات النظام: admin_fee_pct وpaper_bol_fee من الإعدادات العامة، والخدمة والتحويل من credit_requested.
function itemsCfg() {
  const c = cfg();
  let S = {};
  try { S = D.getSettings() || {}; } catch (e) { S = {}; }
  const base = (M.DEFAULT_SETTINGS || {});
  const pick = (v, d) => (v == null || v === '' || !Number.isFinite(Number(v))) ? d : Number(v);
  return {
    service_per_truck: c.service_fee_per_truck,
    admin_fee_pct: pick(S.admin_fee_pct, pick(base.admin_fee_pct, 0)),      // ٠٫٠٣ = ٣٪
    paper_bol_fee: pick(S.paper_bol_fee, pick(base.paper_bol_fee, 0)),      // ٢٥٠
    cash_transfer_fee_pct: c.cash_transfer_fee_pct,
  };
}

function periodOf(cycle, ref) {
  const c = String(cycle || 'monthly');
  const d = isDate(ref) ? day(ref) : new Date().toISOString().slice(0, 10);
  const t = Date.parse(d + 'T00:00:00Z');
  if (c === 'weekly') {
    const dow = new Date(t).getUTCDay();            // 0 = الأحد
    const start = new Date(t - dow * 864e5);
    const end = new Date(start.getTime() + 6 * 864e5);
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }
  const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 0));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

function statementLines(client, from, to) {
  let ops = [];
  try {
    ops = D.db.prepare(`SELECT o.code, o.delivery_date, o.c_rate, o.tons, o.qty_plan, o.status,
        o.det_hours_c_amt, o.det_load_days, o.det_unload_days, o.c_det_rate, o.c_road, o.other_costs, o.det_review, o.need_waybill
      FROM operations o JOIN offers of ON of.code=o.offer
      WHERE of.client=? AND COALESCE(o.delivery_date,'')<>'' AND substr(o.delivery_date,1,10) >= ? AND substr(o.delivery_date,1,10) <= ?
      ORDER BY substr(o.delivery_date,1,10), o.code`).all(String(client || ''), day(from), day(to));
  } catch (e) { throw fail(500, 'تعذر قراءة نقلات العميل — ' + e.message); }   // ٢٦ ديسمبر: كان catch فاضي بيسكت على عمود مش موجود ويطلّع «مفيش نقلات» كذب
  const it = itemsCfg();
  const lines = [];
  for (const o of ops) {
    if (/ملغي|ملغاة/.test(String(o.status || ''))) continue;
    const qty = N(o.tons) || N(o.qty_plan) || 0;
    const price = r2(N(o.c_rate) * qty);
    if (!(price > 0)) continue;
    const service = r2(it.service_per_truck);                                  // ٢٬٢٠٠ للعربية — اسمها «خدمة» في الشاشة
    const admin = r2(price * it.admin_fee_pct);                                // ٣٪ من السعر
    // البياتة/العطلة: بتحسب بعد اعتماد الأدمن بس (DET_OK = «معتمدة»)
    // البياتة: بالساعات من المتخزّن وقت الاعتماد (det_hours_c_amt)، وبالأيام = أيام الانتظار × سعر يوم العميل
    const detApproved = String(o.det_review || '') === 'معتمدة';
    const detByDays = () => { try { const t = C.detDays(o, o.det_load_days, o.det_unload_days); return r2(N(t && t.total) * N(o.c_det_rate)); } catch (e) { return 0; } };
    const detention = detApproved ? (r2(N(o.det_hours_c_amt)) || detByDays()) : 0;
    const road = r2(N(o.c_road));                                              // مصاريف الطريق (مش داخلة في السعر)
    const other = r2(N(o.other_costs));                                        // أي مصاريف تانية
    const bol = (String(o.need_waybill || '') === 'نعم') ? r2(it.paper_bol_fee) : 0;   // البوليصة الورق لو اتطلبت
    // الضريبة من فاتورة النقلة نفسها (أيوه/لأ — الافتراضي لأ). بتظهر صفر لو مفيش.
    let tax = 0;
    try { tax = r2(D.db.prepare("SELECT COALESCE(SUM(vat_amount),0) AS v FROM invoices WHERE op_code=? AND status<>'ملغاة'").get(o.code).v); } catch (e) { tax = 0; }
    const transfer = 0;                                                        // بتتحسب على المتحصل (طريقة السداد) تحت
    let deduction = 0;
    try { deduction = r2(D.db.prepare("SELECT COALESCE(SUM(total),0) AS s FROM credit_notes WHERE op_code=? AND status<>'ملغاة'").get(o.code).s); } catch (e) { deduction = 0; }
    const total = r2(price + service + admin + detention + road + other + bol + transfer + tax);
    lines.push({ operation: o.code, op_date: day(o.delivery_date), price, service, admin_fee: admin, detention, road, other_costs: other, bol_fee: bol, transfer_fee: transfer, tax, total, deduction, net: r2(total - deduction), amount: price });
  }
  return lines;
}

function createStatement(input, actor) {
  ready();
  const client = String((input && input.client) || '').trim();
  const el = eligibility(client);
  if (!partyOf(client)) throw fail(404, 'العميل مش موجود');
  const c = cfg();
  const cycle = String((input && input.cycle) || c.statement_cycle);
  const period = (input && isDate(input.from) && isDate(input.to)) ? { from: day(input.from), to: day(input.to) } : periodOf(cycle, input && input.ref);
  const lines = statementLines(client, period.from, period.to);
  if (!lines.length) throw fail(422, 'مفيش نقلات منفذة في الفترة ' + period.from + ' → ' + period.to, 'CR_EMPTY');
  const gross = r2(lines.reduce((s, l) => s + l.total, 0));          // الإجمالي = مجموع بنود كل نقلة
  const deductions = r2(lines.reduce((s, l) => s + l.deduction, 0));
  const net = r2(gross - deductions);
  const at = D.now();
  const code = nextCode('CRS', 'cr_statements');
  D.db.prepare('INSERT INTO cr_statements(code,client,client_name,cycle,period_from,period_to,gross,deductions,net,currency,status,created_by,created_at,credit_days) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, client, el.name || client, cycle, period.from, period.to, gross, deductions, net, el.currency, 'مقدم للعميل', actor || null, at, 0);
  const ins = D.db.prepare('INSERT INTO cr_statement_lines(statement,operation,op_date,amount,deduction,net,price,service,admin_fee,detention,road,other_costs,bol_fee,transfer_fee,tax,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for (const l of lines) ins.run(code, l.operation, l.op_date, l.amount, l.deduction, l.net, l.price, l.service, l.admin_fee, l.detention, l.road, l.other_costs, l.bol_fee, l.transfer_fee, l.tax, l.total);
  D.audit(actor || 'system', 'cr_statement_created', 'cr_statements', code, { client, cycle, period, gross, deductions, net, lines: lines.length });
  return { code, client, cycle, period, gross, deductions, net, lines, status: 'مقدم للعميل', currency: el.currency };
}

function statementOf(code) { ready(); try { return D.db.prepare('SELECT * FROM cr_statements WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function statementLinesOf(code) { ready(); try { return D.db.prepare('SELECT * FROM cr_statement_lines WHERE statement=? ORDER BY op_date, operation').all(String(code || '')); } catch (e) { return []; } }

// اعتماد العميل: من يوم الاعتماد بيتحسب ميعاد الدفع (credit_days من الطلب/العميل، ومحكوم بالسقف)
function approveStatement(code, opts, actor) {
  ready();
  const st = statementOf(code);
  if (!st) throw fail(404, 'المستخلص ' + code + ' مش موجود');
  if (st.status === 'معتمد') throw fail(409, 'المستخلص معتمد بالفعل (' + st.approved_at + ')');
  const c = cfg();
  const p = partyOf(st.client) || {};
  const req = st.request ? requestOf(st.request) : null;
  const want = Math.trunc(N((opts && opts.credit_days) || (req && req.days) || p.credit_days));
  const days = Math.min(want > 0 ? want : c.max_days, c.max_days);
  const at = D.now();
  const approvedOn = day((opts && opts.on) || at);
  const due = addDays(approvedOn, days);
  D.db.prepare("UPDATE cr_statements SET status='معتمد', approved_by=?, approved_at=?, due_date=?, credit_days=? WHERE code=?")
    .run(String((opts && opts.by) || actor || ''), at, due, days, code);
  D.audit(actor || 'system', 'cr_statement_approved', 'cr_statements', code, { by: (opts && opts.by) || actor, approved_at: at, approved_on: approvedOn, credit_days: days, due_date: due, net: st.net });
  return { code, status: 'معتمد', approved_at: at, credit_days: days, due_date: due, net: N(st.net) };
}

// ---------- (٤) الغرامة + سلّم التحصيل ----------
// قرار محمد ١١:٠٥م: النسبة ÷ ٣٠ × عدد أيام التأخير، على المبلغ المتأخر بس. مفيش شهر كامل ومفيش تقريب لشهر.
function penaltyAmount(overdue, daysLate, options) {
  const c = Object.assign(cfg(), options || {});
  const o = r2(overdue), d = Math.max(0, Math.trunc(N(daysLate)));
  const pct = (c.penalty_pct_per_month / (c.penalty_days_base || 1)) * d;
  const amount = r2(o * pct / 100);
  const supplier = r2(amount * c.supplier_share_pct / 100);
  const agent = r2(amount * c.agent_share_pct / 100);
  const dzl = r2(amount - supplier - agent);
  return { overdue: o, days_late: d, rate_pct_per_month: c.penalty_pct_per_month, days_base: c.penalty_days_base, pct: Math.round(pct * 1e6) / 1e6, amount, split: { supplier, dzl, agent } };
}
function ladderStage(daysLate, options) {
  const c = Object.assign(cfg(), options || {});
  const d = Math.max(0, Math.trunc(N(daysLate)));
  let stage = 0;
  for (const x of c.ladder_days) if (d >= x) stage = x;
  return stage;
}
function collectedOf(code) {
  ready();
  try { return r2(D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM cr_events WHERE statement=? AND kind='collect'").get(String(code || '')).s); } catch (e) { return 0; }
}

function penaltyView(code, asOf) {
  ready();
  const st = statementOf(code);
  if (!st) throw fail(404, 'المستخلص ' + code + ' مش موجود');
  const c = cfg();
  const paid = collectedOf(code);
  // تصحيح تسمية (محمد ٢٥ ديسمبر ١١:٣٥م، عبر main): اللي على العميل **مستحق** (صافي − متحصل)،
  // و**المتأخر** هو الجزء اللي عدّى ميعاد الدفع بس. الغرامة على المتأخر — مش على المستحق.
  const net = r2(st.net);
  const outstanding = r2(Math.max(0, net - paid));
  // قرار محمد ٢٥ ديسمبر ١١:٤١م (عبر main): الكشف لازم يطابق من نظرة — صافي = مدفوع + مستحق،
  // ولو مش متحققة الشاشة تقول خطأ صريح بالفرق، مش رقم مخفي.
  const reconcile = r2(paid + outstanding) === net;
  const base = { code, status: st.status, net, paid, collected: paid, outstanding, overdue: 0, reconcile,
    mismatch: reconcile ? null : r2(net - paid - outstanding), due_date: st.due_date || null, currency: st.currency || M.BASE_CUR };
  if (st.status !== 'معتمد') return Object.assign(base, { applicable: false, why: 'NOT_APPROVED', days_late: 0, pct: 0, amount: 0, split: { supplier: 0, dzl: 0, agent: 0 }, stage: 0 });
  const on = day(asOf) || new Date().toISOString().slice(0, 10);
  const late = Math.max(0, daysBetween(st.due_date, on) || 0);
  const overdue = late > 0 ? outstanding : 0;            // المتأخر = صفر لغاية ما ميعاد الدفع يعدّي
  const calc = penaltyAmount(overdue, late);
  const stage = ladderStage(late);
  const daysToStop = Math.max(0, c.stop_service_days - late);
  return Object.assign(base, {
    applicable: late > 0 && overdue > 0, as_of: on, overdue, days_late: late, pct: calc.pct, rate_pct_per_month: calc.rate_pct_per_month,
    amount: calc.amount, split: calc.split, stage, ladder_days: c.ladder_days,
    stop_service: late >= c.stop_service_days, stop_service_days: c.stop_service_days, days_to_stop: daysToStop,
    legal_requires_approval: true,
    supplier_bears: r2(outstanding * c.supplier_share_pct / 100), dzl_out_of_pocket: 0,
  });
}

// ---------- (٥) لو العميل مادفعش ----------
// المورد شايل الخطر على نصيبه · ديزل مابتدفعش من جيبها · أي تحصيل بيتوزع بنسب كل واحد
function distribution(amount) {
  const c = cfg();
  const a = r2(amount);
  const supplier = r2(a * c.supplier_share_pct / 100);
  const agent = r2(a * c.agent_share_pct / 100);
  const dzl = r2(a - supplier - agent);
  return { amount: a, supplier, dzl, agent, supplier_share_pct: c.supplier_share_pct, agent_share_pct: c.agent_share_pct };
}
function collect(code, amount, opts, actor) {
  ready();
  const st = statementOf(code);
  if (!st) throw fail(404, 'المستخلص ' + code + ' مش موجود');
  if (st.status !== 'معتمد') throw fail(409, 'التحصيل بعد اعتماد المستخلص بس');
  const a = r2(amount);
  if (!(a > 0)) throw fail(400, 'المبلغ لازم يكون أكبر من صفر');
  const paid = collectedOf(code);
  if (r2(paid + a) > N(st.net) + 0.009) throw fail(422, 'التحصيل يعدّي صافي المستخلص (' + st.net + ')');
  const dist = distribution(a);
  const at = D.now();
  D.db.prepare('INSERT INTO cr_events(statement,request,kind,amount,days,at,by,detail) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, null, 'collect', a, null, at, String((opts && opts.by) || actor || ''), JSON.stringify(dist));
  D.audit(actor || 'system', 'cr_statement_collected', 'cr_statements', code, Object.assign({ at }, dist));
  return Object.assign({ code, collected_total: r2(paid + a), remaining: r2(N(st.net) - paid - a) }, dist);
}

function action(code, kind, opts, actor, user) {
  ready();
  const st = statementOf(code);
  if (!st) throw fail(404, 'المستخلص ' + code + ' مش موجود');
  const k = String(kind || '');
  const at = D.now();
  if (k === 'stop_service') {
    const v = penaltyView(code, (opts && opts.as_of) || at);
    if (!v.stop_service) throw fail(422, 'إيقاف الخدمة بعد ' + v.stop_service_days + ' يوم تأخير — فاضل ' + v.days_to_stop + ' يوم', 'CR_STOP_TOO_EARLY');
    D.db.prepare('INSERT INTO cr_events(statement,request,kind,amount,days,at,by,detail) VALUES(?,?,?,?,?,?,?,?)')
      .run(code, null, 'stop_service', null, v.days_late, at, actor || '', JSON.stringify({ days_late: v.days_late, stage: v.stage }));
    D.audit(actor || 'system', 'cr_service_stopped', 'cr_statements', code, { days_late: v.days_late });
    return { code, action: 'stop_service', at, days_late: v.days_late };
  }
  if (k === 'legal') {
    if (st.status !== 'معتمد') throw fail(409, 'الإجراء القانوني على مستخلص معتمد بس', 'CR_NOT_APPROVED');
    // قرار محمد ٢٥ ديسمبر (عبر main): الإجراء القانوني بموافقة محمد بس — والمصرّح لهم بالاسم في القايمة
    // `legal_action_authorized` (افتراضي [3, 159]). الدور التنفيذي لوحده مش كفاية.
    const allowed = (cfg().legal_action_authorized || []).map(Number);
    const uid = Number((user && user.id) || 0);
    if (!uid || !allowed.includes(uid)) {
      try { D.audit(actor || 'system', 'cr_legal_refused', 'cr_statements', code, { uid, role: String((user && user.role) || ''), why: 'legal_needs_named_approver' }); } catch (e) {}
      throw fail(403, 'الإجراء القانوني بموافقة محمد بس — الحساب (' + (uid || 'بدون رقم') + ') مش في قايمة المصرّح لهم', 'CR_LEGAL_NEEDS_OWNER');
    }
    D.db.prepare('INSERT INTO cr_events(statement,request,kind,amount,days,at,by,detail) VALUES(?,?,?,?,?,?,?,?)')
      .run(code, null, 'legal', null, null, at, actor || '', JSON.stringify({ approved_by: actor || '', uid }));
    D.audit(actor || 'system', 'cr_legal_approved', 'cr_statements', code, { uid, at });
    return { code, action: 'legal', at, approved_by: actor || '' };
  }
  throw fail(400, 'إجراء غير معروف: ' + k);
}

// ---------- (٦) الحد المعتمد (صف «الأوامر» + العمود H) ----------
function approveLimit(input, actor, user) {
  ready();
  const client = String((input && input.client) || '').trim();
  const p = partyOf(client);
  if (!p) throw fail(404, 'العميل مش موجود');
  const amount = r2(input && input.amount);
  if (!(amount > 0)) throw fail(400, 'الحد لازم يكون أكبر من صفر');
  const row = String((input && input.sheet_row) || '').trim();
  if (!row) throw fail(422, 'الحد لازم يتسجل بصف في «الأوامر» وموافقة محمد في العمود H (sheet_row مطلوب)', 'CR_SHEET_ROW');
  const at = D.now();
  D.db.prepare('UPDATE parties SET credit_limit=?, updated_at=?, updated_by=? WHERE code=?').run(amount, at, actor || null, client);
  D.db.prepare('INSERT INTO cr_approvals(client,kind,amount,sheet_row,by,at,note) VALUES(?,?,?,?,?,?,?)')
    .run(client, 'limit', amount, row, String((input && input.by) || actor || ''), at, String((input && input.note) || '') || null);
  D.audit(actor || 'system', 'cr_limit_approved', 'parties', client, { amount, sheet_row: row, by: (input && input.by) || actor, at });
  return { client, limit: amount, sheet_row: row, approved_at: at, by: (input && input.by) || actor || '' };
}
function approveException(input, actor) {
  ready();
  const client = String((input && input.client) || '').trim();
  if (!partyOf(client)) throw fail(404, 'العميل مش موجود');
  const at = D.now();
  D.db.prepare('INSERT INTO cr_approvals(client,kind,amount,sheet_row,by,at,note) VALUES(?,?,?,?,?,?,?)')
    .run(client, 'exception', null, null, String((input && input.by) || actor || ''), at, String((input && input.note) || '') || null);
  D.audit(actor || 'system', 'cr_exception_approved', 'parties', client, { by: (input && input.by) || actor, at, note: (input && input.note) || null });
  return { client, kind: 'exception', approved_at: at, by: (input && input.by) || actor || '' };
}

// ---------- الشاشة: كل عملاء الآجل في نظرة واحدة ----------
function clientsOverview() {
  ready();
  let rows = [];
  try { rows = D.db.prepare("SELECT code, name, type, credit_limit, commercial_reg, tax_no FROM parties WHERE type IN ('عميل مباشر','عميل باطن') AND COALESCE(is_archived,0)=0 ORDER BY code").all(); } catch (e) { rows = []; }
  return rows.map((p) => { const e = eligibility(p.code); return { code: p.code, name: p.name || p.code, type: p.type, eligible: e.eligible, credit_available: e.credit_available, reasons: e.reasons, on_time_trips: e.on_time_trips, limit: e.limit, open_credit: e.open_credit, headroom: e.headroom, exception: e.exception, docs_ok: e.docs.ok }; });
}
function requestsOverview(filter) {
  ready();
  const f = filter || {};
  let rows = [];
  const args = [], where = [];
  if (f.client) { where.push('r.client=?'); args.push(String(f.client)); }
  try {
    rows = D.db.prepare('SELECT r.* FROM cr_requests r' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY r.id DESC LIMIT 200').all(...args);
  } catch (e) { rows = []; }
  return rows.map((r) => ({ code: r.code, client: r.client, client_name: r.client_name, amount: r2(r.amount), days: r.days, status: r.status, created_at: r.created_at, created_by: r.created_by, limit_snapshot: r.limit_snapshot,
    suppliers: supplierRows(r.code).map((s) => ({ supplier: s.supplier, name: s.supplier_name, days: s.days, amount: r2(s.amount), status: s.status, decided_by: s.decided_by, decided_at: s.decided_at, risk_ack: !!N(s.risk_ack) })) }));
}
function statementsOverview(filter) {
  ready();
  const f = filter || {};
  const where = [], args = [];
  if (f.client) { where.push('client=?'); args.push(String(f.client)); }
  let rows = [];
  try { rows = D.db.prepare('SELECT * FROM cr_statements' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT 200').all(...args); } catch (e) { rows = []; }
  const today = new Date().toISOString().slice(0, 10);
  const withLines = rows.length <= 20;   // الشاشة بتعرض بنود كل مستخلص — العدد محدود عشان مفيش استعلامات كتير
  return rows.map((s) => { let pv = null; try { pv = penaltyView(s.code, today); } catch (e) { pv = null; } return { code: s.code, client: s.client, client_name: s.client_name, cycle: s.cycle, period_from: s.period_from, period_to: s.period_to, gross: r2(s.gross), deductions: r2(s.deductions), net: r2(s.net), currency: s.currency, status: s.status, approved_at: s.approved_at, due_date: s.due_date, credit_days: s.credit_days, penalty: pv, lines: withLines ? statementLinesOf(s.code) : [] }; });
}

// ---------- الراوت ----------
const STAFF = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr', 'operations', 'ops_mgr', 'sales', 'sales_mgr', 'data', 'reports', 'followup'];
const READ = STAFF.concat(['reviewer']);

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'credit-requested') return false;
  const me = u || null;
  if (!me) throw forbid('لازم تسجيل دخول');
  const role = String(me.role || '');
  const party = String(me.party || '');
  const staff = READ.includes(role);
  const q = (() => { try { return Object.fromEntries(new URL(String(url || ''), 'http://x').searchParams); } catch (e) { return {}; } })();
  const seg = p.slice(1);
  const body = async () => { try { return (readBody ? (await readBody(req)) : null) || {}; } catch (e) { return {}; } };

  // نص الشرط — أي حساب مسجل يشوفه (المورد لازم يشوفه قبل الموافقة)
  if (seg[0] === 'terms' && method === 'GET') return send(res, 200, supplierTerms()), true;

  // مورد: طلباته هو بس + فلتره هو
  if (seg[0] === 'mine' && method === 'GET') {
    if (!party) throw forbid('الحساب ده مش مربوط بمورد');
    ready();
    const rows = D.db.prepare("SELECT request, days, amount, status, decided_by, decided_at FROM cr_request_suppliers WHERE supplier=? ORDER BY id DESC LIMIT 100").all(party);
    return send(res, 200, { supplier: party, accepts_delay: supplierAccepts(party), terms: supplierTerms(), rows: rows.map((r) => ({ request: r.request, days: r.days, amount: r2(r.amount), status: r.status, decided_by: r.decided_by, decided_at: r.decided_at })) }), true;
  }
  if (seg[0] === 'supplier-pref' && method === 'POST') {
    const b = await body();
    const target = String(b.supplier || party || '');
    if (!target) throw bad('حدد المورد');
    if (party && party !== target && !['admin', 'executive'].includes(role)) throw forbid('تقدر تغيّر فلترك إنت بس');
    if (!party && !['admin', 'executive'].includes(role)) throw forbid('فلتر الموردين للإدارة');
    return send(res, 200, setSupplierPref(target, !!b.accepts_delay, me.username)), true;
  }
  if (seg[0] === 'suppliers' && method === 'GET') {
    if (!staff) throw forbid('فلتر الموردين للمكتب بس');
    return send(res, 200, { rows: dispatchList(), terms: supplierTerms() }), true;
  }

  const partyOwnConsent = !!party && seg[0] === 'requests' && seg[2] === 'consent';
  const partyOwnStatement = !!party && seg[0] === 'statements' && (seg[2] === 'approve' || (!seg[1] && method === 'GET'));
  const partyOwnElig = !!party && seg[0] === 'eligibility' && method === 'GET';
  if (!staff && !partyOwnConsent && !partyOwnStatement && !partyOwnElig) throw forbid('الآجل المطلوب للمكتب والموردين بس');

  if (seg[0] === 'eligibility' && method === 'GET') return send(res, 200, eligibility(partyOwnElig && !staff ? party : q.client)), true;
  if (seg[0] === 'clients' && method === 'GET') return send(res, 200, { rows: clientsOverview(), cfg: cfg() }), true;
  if (seg[0] === 'requests' && method === 'GET') return send(res, 200, { rows: requestsOverview({ client: q.client }), cfg: cfg() }), true;
  if (seg[0] === 'requests' && method === 'POST' && !seg[1]) {
    if (!staff) throw forbid('إنشاء طلب آجل للمكتب');
    const b = await body();
    return send(res, 201, createRequest(b, me.username)), true;
  }
  if (seg[0] === 'requests' && seg[2] === 'consent' && method === 'POST') {
    const b = await body();
    const sup = String(b.supplier || party || '');
    if (party && party !== sup) throw forbid('الموافقة من المورد نفسه بس');
    if (!party && !['admin', 'executive'].includes(role)) throw forbid('الموافقة من المورد نفسه بس');
    return send(res, 200, consent(seg[1], sup, b.decision, b, me.username)), true;
  }
  if (seg[0] === 'statements' && seg[2] === 'penalty' && method === 'GET') {
    if (!staff) throw forbid('حساب الغرامة للمكتب');
    return send(res, 200, penaltyView(seg[1], q.as_of)), true;
  }
  if (seg[0] === 'statements' && method === 'GET') {
    if (seg[1]) {
      const st = statementOf(seg[1]);
      if (!st) throw nf();
      if (party && party !== st.client && !staff) throw forbid('المستخلص بتاع العميل صاحبه');
      return send(res, 200, { statement: st, lines: statementLinesOf(seg[1]), penalty: penaltyView(seg[1], q.as_of) }), true;
    }
    return send(res, 200, { rows: statementsOverview({ client: partyOwnStatement && !staff ? party : q.client }), cfg: cfg() }), true;
  }
  if (seg[0] === 'statements' && method === 'POST' && !seg[1]) {
    if (!staff) throw forbid('إنشاء المستخلص للمكتب');
    return send(res, 201, createStatement(await body(), me.username)), true;
  }
  if (seg[0] === 'statements' && seg[2] === 'approve' && method === 'POST') {
    const b = await body();
    const st = statementOf(seg[1]);
    if (!st) throw nf();
    if (party && party !== st.client && !staff) throw forbid('اعتماد المستخلص من العميل صاحبه');
    return send(res, 200, approveStatement(seg[1], b, me.username)), true;
  }
  if (seg[0] === 'statements' && seg[2] === 'collect' && method === 'POST') {
    if (!staff) throw forbid('تسجيل التحصيل للمكتب');
    const b = await body();
    return send(res, 200, collect(seg[1], b.amount, b, me.username)), true;
  }
  if (seg[0] === 'statements' && seg[2] === 'action' && method === 'POST') {
    const b = await body();
    return send(res, 200, action(seg[1], b.kind, b, me.username, me)), true;
  }
  if (seg[0] === 'limits' && method === 'POST') {
    if (!['admin', 'executive'].includes(role)) throw forbid('اعتماد الحد الائتماني للمالك أو المدير التنفيذي');
    return send(res, 200, approveLimit(await body(), me.username, me)), true;
  }
  if (seg[0] === 'exceptions' && method === 'POST') {
    if (!['admin', 'executive'].includes(role)) throw forbid('الاستثناء بموافقة محمد أو مصرّح له');
    return send(res, 200, approveException(await body(), me.username)), true;
  }
  throw nf();
}

module.exports = { ensure, cfg, itemsCfg, eligibility, onTimeTrips, openCredit, createRequest, consent, supplierTerms, setSupplierPref, dispatchList, supplierAccepts,
  createStatement, approveStatement, statementLines, periodOf, penaltyAmount, ladderStage, penaltyView, collect, distribution, action,
  approveLimit, approveException, clientsOverview, requestsOverview, statementsOverview, route, TERMS_VERSION };
