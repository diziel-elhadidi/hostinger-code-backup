'use strict';
// creditnotes.js — UJ-CP-6.1 (2026-12-22): إشعار دائن للعميل كمستند مرقّم.
//   قبل كده كان فيه «رصيد دائن» في client_credits بس، مفيش مستند بيتصدر للعميل ولا قيد مربوط بيه.
//   القواعد:
//     • المستند مرقّم (CN-YYYY-NNNN) وبيتحفظ: مفيش تعديل ومفيش حذف — الإلغاء بيحط الحالة «ملغاة» بسبب.
//     • القيد في الدفتر مشتق من المستند نفسه (journal.js) ومرجعه رقم الإشعار — مش حساب تاني من الرصيد.
//     • مفيش مساس بمصدر رصيد العميل (client_credits مقابل parties.balance) — ده قرار منفصل عند محمد.
//     • بيانات الاختبار متوسمة is_test، وكل قراءة بتفلتر بمفتاح db.js الوحيد TEST_FILTER_SQL.
//   GET  /api/credit-notes?party=&from=&to=&cur=
//   GET  /api/credit-notes/<code>
//   POST /api/credit-notes            { party, issue_date, subtotal, vat_rate, reason, invoice_no?, op_code? }
//   POST /api/credit-notes/<code>/void { reason }
const M = require('./meta'); const D = require('./db');
let MEV = null; try { MEV = require('./moneyevents'); } catch (e) { MEV = null; }

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const today = () => String(D.now() || new Date().toISOString()).slice(0, 10);
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
// RAW-INSERT-USES-SAME-FLAG (١ يناير ٢٠٢٧): الوسم من نفس قاعدة D.insert — علامة صاحب العملية مش علامة البيئة.
const TESTF = () => { try { return (typeof D.isTestStamp === 'function') ? D.isTestStamp() : 0; } catch (e) { return 0; } };
const NO_TEST = (tbl, alias) => {
  try {
    if (typeof D.isTestEnv === 'function' && D.isTestEnv()) return '';
    if (typeof D.testFilterOn === 'function' && !D.testFilterOn()) return '';
    if (typeof D.hasTestCol === 'function' && !D.hasTestCol(tbl)) return '';
    const a = alias || tbl;
    return ' AND (' + String(D.TEST_FILTER_SQL || "CAST(ifnull(is_test,'0') AS INTEGER)=0").replace(/\bis_test\b/g, a + '.is_test') + ') ';
  } catch (e) { return ''; }
};

let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS credit_notes(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    party TEXT NOT NULL,
    party_name TEXT,
    currency TEXT,
    issue_date TEXT NOT NULL,
    invoice_no TEXT,
    op_code TEXT,
    reason TEXT,
    subtotal REAL NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 0,
    vat_amount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'صادرة',
    void_reason TEXT,
    void_by TEXT,
    void_at TEXT,
    created_by TEXT,
    created_at TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS credit_notes_party ON credit_notes(party, issue_date);`);
  // SHORTAGE-CREDIT-NOTE (قرار محمد ٢٥ ديسمبر ٢٠٢٦): الإشعار ممكن ينشأ من مصدر آلي (عجز نقلة)،
  //   والمصدر بيتسجل عشان الإعادة ماتعملش إشعار تاني ولا تلغي إشعار يدوي.
  try { if (!D.db.prepare('PRAGMA table_info(credit_notes)').all().map((c) => c.name).includes('source')) D.db.exec('ALTER TABLE credit_notes ADD COLUMN source TEXT'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'creditnotes.js:59' });}
  _ok = true;
}

function partyName(code) { try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(String(code || '')); return (p && p.name) || String(code || ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'creditnotes.js:63' }); return String(code || ''); } }

function nextCode(date) {
  const y = String(date || today()).slice(0, 4);
  const pre = 'CN-' + y + '-';
  // RAW-INSERT-USES-SAME-FLAG (١ يناير ٢٠٢٧): الترقيم لازم يشوف **كل** الصفوف — صفوف الاختبار كمان.
  //   كان بيقرا بفلتر الجلسة، فإشعار حقيقي (is_test=0) بيبقى مخفي عن حساب تيست (والعكس)،
  //   وnextCode بيرجّع نفس الكود ⇒ UNIQUE constraint failed: credit_notes.code.
  //   نفس القاعدة المطبّقة في db.js:834 («ترقيم الأكواد يجب أن يرى صفوف الاختبار أيضًا»).
  const _unfiltered = (typeof D.withTest === 'function') ? D.withTest : (fn) => fn();   // الهارنسات اللي بتعمل stub لـdb من غير withTest
  const r = _unfiltered(() => D.db.prepare("SELECT code FROM credit_notes WHERE code LIKE ? ORDER BY id DESC LIMIT 1").get(pre + '%'));
  const n = r ? (parseInt(String(r.code).slice(pre.length), 10) || 0) : 0;
  return pre + String(n + 1).padStart(4, '0');
}

function view(code) {
  ensure();
  const r = D.db.prepare('SELECT * FROM credit_notes WHERE code=?').get(String(code || ''));
  if (!r) return null;
  return {
    code: r.code, party: r.party, party_name: r.party_name || partyName(r.party), currency: r.currency || 'جنيه',
    issue_date: r.issue_date, invoice_no: r.invoice_no || null, op_code: r.op_code || null, reason: r.reason || null,
    subtotal: r2(r.subtotal), vat_rate: N(r.vat_rate), vat_amount: r2(r.vat_amount), total: r2(r.total),
    status: r.status, void_reason: r.void_reason || null, void_by: r.void_by || null, void_at: r.void_at || null, source: r.source || null,
    created_by: r.created_by || null, created_at: r.created_at || null, is_test: Number(r.is_test || 0) ? 1 : 0,
  };
}

function list(q) {
  ensure();
  const o = q || {}; const party = String(o.party || '').trim(); const from = String(o.from || '').slice(0, 10); const to = String(o.to || '').slice(0, 10);
  let sql = 'SELECT * FROM credit_notes WHERE 1=1' + NO_TEST('credit_notes');
  const args = [];
  if (party) { sql += ' AND party=?'; args.push(party); }
  if (from) { sql += ' AND issue_date>=?'; args.push(from); }
  if (to) { sql += ' AND issue_date<=?'; args.push(to); }
  sql += ' ORDER BY issue_date DESC, id DESC LIMIT 500';
  const rows = D.db.prepare(sql).all.apply(D.db.prepare(sql), args).map((r) => view(r.code));
  const totals = rows.filter((r) => r.status !== 'ملغاة').reduce((a, r) => ({ subtotal: r2(a.subtotal + r.subtotal), vat_amount: r2(a.vat_amount + r.vat_amount), total: r2(a.total + r.total) }), { subtotal: 0, vat_amount: 0, total: 0 });
  return { rows, totals, count: rows.length };
}

// إصدار إشعار دائن: المبلغ قبل الضريبة + نسبة الضريبة (الضريبة بتتخصم من المستحق، مش بتتزود)
// opts.inTx: التنفيذ جوّه معاملة مفتوحة عند المنادي (الفاتورة + إشعار العجز بيتكتبوا مع بعض أو ما بيتكتبوش)
function create(input, u, opts) {
  ensure();
  const b = input || {};
  const party = String(b.party || '').trim();
  if (!party) { const e = new Error('حدد العميل'); e.status = 400; throw e; }
  const subtotal = r2(b.subtotal != null ? b.subtotal : b.amount);
  if (!(subtotal > 0)) { const e = new Error('اكتب مبلغ الإشعار قبل الضريبة (أكبر من صفر)'); e.status = 400; throw e; }
  // ٣١ ديسمبر ٢٠٢٦ (توحيد الوحدة): vat_rate بيتخزن **كسر** زي باقي النظام (٠٫١٤ = ١٤٪).
  const _vatIn = b.vat_rate == null || b.vat_rate === '' ? null : require('./pct').parsePctInput(b.vat_rate);
  const vatRate = _vatIn == null ? 0 : (_vatIn.ok ? _vatIn.value : NaN);
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate >= 1) { const e = new Error('نسبة الضريبة كسر من صفر لأقل من ١ (٠٫١٤ = ١٤٪)'); e.status = 400; throw e; }
  const vat = r2(subtotal * vatRate);
  const total = r2(subtotal + vat);
  const date = String(b.issue_date || today()).slice(0, 10);
  const cur = String(b.currency || 'جنيه').slice(0, 12);
  const at = D.now();
  const source = b.source ? String(b.source).slice(0, 30) : null;
  let code = null;
  const work = () => {
    code = nextCode(date);
    D.db.prepare('INSERT INTO credit_notes(code,party,party_name,currency,issue_date,invoice_no,op_code,reason,subtotal,vat_rate,vat_amount,total,status,created_by,created_at,is_test,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, party, partyName(party), cur, date, b.invoice_no ? String(b.invoice_no).slice(0, 40) : null, b.op_code ? String(b.op_code) : null,
        b.reason ? String(b.reason).slice(0, 300) : null, subtotal, vatRate, vat, total, 'صادرة', WHO(u), at, TESTF(), source);
    if (MEV) MEV.record({ op: b.op_code || null, kind: 'credit_note', amount: total, actor: WHO(u), ref: code, note: b.reason ? String(b.reason).slice(0, 120) : 'إشعار دائن للعميل' });
    D.audit(WHO(u), 'credit_note_create', 'credit_notes', code, { party, subtotal, vat_rate: vatRate, vat, total, currency: cur, source });
  };
  if (opts && opts.inTx) work(); else { D.tx(work); D.bump(); }
  return view(code);
}

// ---- SHORTAGE-CREDIT-NOTE (قرار محمد ٢٥ ديسمبر ٢٠٢٦) -------------------------------------
//   العجز **مابيخصمش من الفاتورة**: الفاتورة بتفضل زي ما اتعملت (إجماليها وضريبتها زي ما هما).
//   العجز بيطلع **إشعار دائن منفصل** مربوط بالفاتورة والنقلة، وليه قيده الخاص:
//     من ح/ إيرادات النقل (بقيمة العجز)  ·  إلى ح/ العملاء (بقيمة العجز)
//   فاللي بينزل هو رصيد العميل، مش مستند الفاتورة. مثال محمد: نقلة ١٠٬٠٠٠ + ضريبة ١٤٪ = ١١٬٤٠٠،
//   عجز ٥٠٠ ⇒ رصيد العميل ١٠٬٩٠٠ (الإشعار ٥٠٠ بضريبة صفر — الضريبة على الفاتورة زي ما هي).
//   إعادة النداء مابتكررش الإشعار: إشعار واحد لكل نقلة، والملغى مش بيرجع.
function shortageFor(opCode, u, opts) {
  ensure();
  const op = String(opCode || '').trim();
  if (!op) return null;
  // قيمة العجز على العميل = مجموع بنود العجز المعتمدة على النقلة — نفس مصدر compute (status='معتمد' بس)
  let amount = 0;
  try { const r = D.db.prepare("SELECT COALESCE(SUM(c_amount),0) amt FROM shortages WHERE operation=? AND status='معتمد'" + NO_TEST('shortages')).get(op); amount = r2(r && r.amt); }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'creditnotes.js:146' }); return null; }
  const had = D.db.prepare("SELECT code, subtotal FROM credit_notes WHERE op_code=? AND source='shortage' AND COALESCE(status,'')<>'ملغاة' ORDER BY id DESC LIMIT 1").get(op);
  // إشعار واحد لكل نقلة بالمبلغ الصح: لو المبلغ اتغيّر (بند عجز تاني اتقرر، أو بند اتلغى والباقي لسه معتمد)
  // المستند القديم **مايتعدلش** — بيتلغى بسبب التصحيح وبيطلع واحد جديد بالمبلغ الصح. الملغى مش بيدخل الدفتر،
  // فالقيود بتفضل قيد واحد بالمبلغ الصح، مش اتنين ومش مبلغ قديم.
  if (had && Math.abs(r2(had.subtotal) - amount) < 0.005) return view(had.code);
  if (had) {
    const why = amount > 0 ? ('تصحيح مبلغ العجز إلى ' + amount) : String((opts && opts.voidReason) || 'إلغاء قرار العجز');
    voidNote(had.code, { reason: why }, u, opts);
  }
  if (!(amount > 0)) return null;
  // لازم فاتورة صادرة تربط الإشعار بيها — من غير فاتورة مفيش مستند يتخصم منه
  const inv = D.db.prepare("SELECT invoice_no, party_code, currency, vat_rate, vat_amount FROM invoices WHERE op_code=? AND COALESCE(status,'') NOT IN ('ملغاة','محذوفة') ORDER BY id DESC LIMIT 1").get(op);
  if (!inv || !inv.party_code) return null;
  // قرار محمد ٢٥ ديسمبر (عبر main): الضريبة بتنزل مع العجز — الفاتورة عليها ضريبة ⇒ الإشعار بنفس النسبة،
  //   والفاتورة بلا ضريبة ⇒ الإشعار بلا ضريبة. النسبة بتتقرا من الفاتورة نفسها (مصدر واحد)، مش من الإعدادات
  //   — عشان لو الإعداد اتغيّر بعد الفاتورة الإشعار يفضل متسق معاها. عجز ٥٠٠ + ١٤٪ ⇒ إشعار ٥٧٠ ورصيد ١٠٬٨٣٠.
  const _ivRate = r2((N(inv.vat_rate) || 0) * 100);
  const _ivHasVat = N(inv.vat_amount) > 0.005;   // الضريبة الفعلية على الفاتورة هي الحاكم — vat_rate ممكن يكون متسجل والفاتورة بلا ضريبة
  return create({
    party: inv.party_code, subtotal: amount, vat_rate: _ivHasVat ? _ivRate : 0,
    currency: inv.currency || 'جنيه', issue_date: today(),
    invoice_no: inv.invoice_no, op_code: op, source: 'shortage',
    reason: 'عجز على النقلة ' + op + ' — إشعار دائن على الفاتورة ' + inv.invoice_no,
  }, u, opts);
}

// إلغاء قرار العجز بعد ما الإشعار طلع ⇒ نفس المزامنة: المبلغ الجديد (الباقي المعتمد) أو إلغاء الإشعار لو مفيش عجز
function voidShortageFor(opCode, reason, u, opts) {
  return shortageFor(opCode, u, Object.assign({}, opts || {}, { voidReason: String(reason || 'إلغاء قرار العجز') }));
}

// الإلغاء = بطلان المستند بسبب (مفيش حذف) — والقيد بيسقط معاه لأنه مشتق
function voidNote(code, input, u, opts) {
  ensure();
  const v = view(code);
  if (!v) { const e = new Error('الإشعار غير موجود'); e.status = 404; throw e; }
  if (v.status === 'ملغاة') { const e = new Error('الإشعار ملغى بالفعل'); e.status = 400; throw e; }
  const reason = String((input && (input.reason || input.note)) || '').trim().slice(0, 300);
  if (reason.length < 3) { const e = new Error('اكتب سبب الإلغاء'); e.status = 400; throw e; }
  const work = () => {
    D.db.prepare("UPDATE credit_notes SET status='ملغاة', void_reason=?, void_by=?, void_at=? WHERE code=?").run(reason, WHO(u), D.now(), String(code));
    if (MEV) MEV.record({ op: v.op_code || null, kind: 'credit_note_void', amount: v.total, actor: WHO(u), ref: String(code), note: reason });
    D.audit(WHO(u), 'credit_note_void', 'credit_notes', String(code), { reason, total: v.total });
  };
  if (opts && opts.inTx) work(); else { D.tx(work); D.bump(); }
  return view(code);
}

const READ = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'reviewer', 'sales'];
const WRITE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad, nf } = ctx;
  if (p[0] !== 'credit-notes') return false;
  const role = String((u && u.role) || '');
  if (!READ.includes(role)) throw forbid('إشعارات الدائن للحسابات والإدارة والمبيعات');
  if (method === 'GET' && !p[1]) {
    const q = (k) => (url && url.searchParams.get(k)) || null;
    return send(res, 200, list({ party: q('party'), from: q('from'), to: q('to') })), true;
  }
  if (method === 'GET' && p[1]) { const v = view(decodeURIComponent(p[1])); if (!v) throw nf('الإشعار غير موجود'); return send(res, 200, v), true; }
  if (method === 'POST' && !p[1]) {
    if (!WRITE.includes(role)) throw forbid('إصدار إشعار دائن للحسابات والإدارة');
    return send(res, 200, create(await readBody(req), u)), true;
  }
  // إصدار إشعار العجز يدويًا (لعجز اتقرر بعد ما الفاتورة طلعت) — نفس الدالة اللي الفاتورة بتنادي عليها
  if (method === 'POST' && p[1] === 'shortage') {
    if (!WRITE.includes(role)) throw forbid('إصدار إشعار دائن للحسابات والإدارة');
    const b = await readBody(req);
    const op = String((b && (b.op_code || b.operation)) || '').trim();
    if (!op) throw bad('op_code مطلوب');
    const v = shortageFor(op, u);
    if (!v) throw bad('مفيش عجز معتمد على النقلة دي، أو مفيش فاتورة صادرة تتخصم منها');
    return send(res, 200, v), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'void') {
    if (!WRITE.includes(role)) throw forbid('إلغاء إشعار الدائن للحسابات والإدارة');
    return send(res, 200, voidNote(decodeURIComponent(p[1]), await readBody(req), u)), true;
  }
  throw nf('المسار غير موجود');
}

module.exports = { ensure, create, view, list, voidNote, shortageFor, voidShortageFor, route, READ, WRITE };
