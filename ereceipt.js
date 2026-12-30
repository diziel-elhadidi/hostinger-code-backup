'use strict';
/* ================= UJ-NEW-15 — الإيصال الإلكتروني (٣٠ ديسمبر ٢٠٢٦) =================
 * البند: أي مبلغ بيتحصل، العميل ياخد إيصال إلكتروني برقم ثابت وبصمة — يتطبع أو يتبعت، ويتأكد منه أي حد.
 *  ١) الرقم تسلسلي بالشهر: `RC-YYYYMM-000001` — ما يتكررش، وما بيتولدش بالعشوائي.
 *     العدّاد في جدول `receipt_counters` وبيتزوّد **جوه معاملة واحدة** مع الإدراج (`BEGIN IMMEDIATE`)،
 *     مش `COUNT(*)` على الجدول: `COUNT(*)` بيخلي إصدارين في نفس اللحظة ياخدوا نفس الرقم، وبيرجّع رقم مستعمل لو صف اتشال.
 *  ٢) الإيصال بيحمل: الطرف · المبلغ والعملة · طريقة الدفع · التاريخ · النقلة/الفاتورة لو موجودة · مين أصدره.
 *  ٣) **بصمة** (sha256) على الحقول الجوهرية: أي تعديل بعد الإصدار يخلي البصمة ما تطابقش — والتحقق بيرفض.
 *  ٤) الإيصال **سجل** — مش بيعمل قيد ولا بيعدّل أي حساب. القيد في دفتر اليومية مكانه، وده إثبات للعميل.
 * ⚠ مفيش أي كتابة على الفلوس: الجدول `ereceipts` مستقل، ومفيش أي UPDATE على مبلغ بعد الإصدار (الإلغاء بحالة).
 */
const crypto = require('node:crypto');

const LABELS = {
  methods: {
    CASH: { ar: 'نقدي', en: 'Cash' },
    BANK: { ar: 'تحويل بنكي', en: 'Bank transfer' },
    INSTAPAY: { ar: 'إنستاباي', en: 'InstaPay' },
    CHEQUE: { ar: 'شيك', en: 'Cheque' },
    WALLET: { ar: 'محفظة إلكترونية', en: 'E-wallet' },
    CARD: { ar: 'بطاقة', en: 'Card' },
  },
  states: {
    ISSUED: { ar: 'صادر', en: 'Issued' },
    VOID: { ar: 'ملغي', en: 'Void' },
  },
  errors: {
    UNKNOWN_PARTY: { ar: 'الطرف مش مسجّل في الأطراف', en: 'Party is not a registered party' },
    BAD_AMOUNT: { ar: 'المبلغ لازم يكون أكبر من صفر', en: 'Amount must be greater than zero' },
    BAD_PARTY: { ar: 'الطرف مطلوب', en: 'Party is required' },
    BAD_METHOD: { ar: 'طريقة الدفع غير معروفة', en: 'Unknown payment method' },
    TAMPERED: { ar: 'البصمة مش مطابقة — الإيصال اتغيّر بعد الإصدار', en: 'Checksum mismatch - receipt changed after issue' },
  },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r2 = (n) => Math.round(n * 100) / 100;

// رقم الإيصال: RC-YYYYMM-000123
function receiptNo(atIso, seq) {
  const d = new Date(atIso || Date.now());
  const ym = String(d.getUTCFullYear()) + String(d.getUTCMonth() + 1).padStart(2, '0');
  return 'RC-' + ym + '-' + String(Math.max(1, Math.floor(num(seq, 1)))).padStart(6, '0');
}

// الحقول الجوهرية اللي البصمة بتتحسب عليها — الترتيب ثابت
function canonical(r) {
  return [r.number, r.party, r.amount, r.currency, r.method, String(r.paid_at || '').slice(0, 10), r.operation || ''].join('|');
}
function checksum(r) {
  return crypto.createHash('sha256').update(canonical(r), 'utf8').digest('hex').slice(0, 32);
}

function validatePayment(p) {
  const x = p || {};
  const amount = num(x.amount, 0);
  if (!(amount > 0)) return { ok: false, code: 'BAD_AMOUNT', ar: LABELS.errors.BAD_AMOUNT.ar, en: LABELS.errors.BAD_AMOUNT.en };
  if (!String(x.party || '').trim()) return { ok: false, code: 'BAD_PARTY', ar: LABELS.errors.BAD_PARTY.ar, en: LABELS.errors.BAD_PARTY.en };
  const method = String(x.method || '').trim().toUpperCase();
  if (method && !LABELS.methods[method]) return { ok: false, code: 'BAD_METHOD', ar: LABELS.errors.BAD_METHOD.ar, en: LABELS.errors.BAD_METHOD.en };
  return { ok: true, amount: r2(amount), method: method || 'CASH' };
}

// بناء الإيصال (من غير قاعدة) — البصمة جزء منه
function buildReceipt(payment, opts) {
  const v = validatePayment(payment);
  if (!v.ok) return { ok: false, code: v.code, ar: v.ar, en: v.en };
  const o = opts || {};
  const at = String(o.at || new Date().toISOString());
  const receipt = {
    number: String(o.number || receiptNo(at, o.seq)),
    party: String(payment.party).trim(),
    amount: v.amount,
    currency: String(payment.currency || 'EGP').toUpperCase(),
    method: v.method,
    method_ar: LABELS.methods[v.method].ar,
    method_en: LABELS.methods[v.method].en,
    paid_at: at,
    operation: String(payment.operation || '').trim().toUpperCase(),
    invoice: String(payment.invoice || '').trim(),
    note: String(payment.note || ''),
    state: 'ISSUED',
    state_ar: LABELS.states.ISSUED.ar,
    state_en: LABELS.states.ISSUED.en,
  };
  receipt.checksum = checksum(receipt);
  return Object.assign({ ok: true }, receipt);
}

// التحقق: أي تعديل على المبلغ/الطرف/الطريقة/التاريخ/النقلة بيقلب النتيجة
function verifyReceipt(receipt) {
  const r = receipt || {};
  if (!r.number || !r.checksum) return { ok: false, code: 'BAD_RECEIPT', ar: 'إيصال ناقص', en: 'Incomplete receipt' };
  const expected = checksum(r);
  const ok = expected === String(r.checksum);
  return { ok, expected, given: r.checksum, code: ok ? 'OK' : 'TAMPERED', ar: ok ? 'مطابق' : LABELS.errors.TAMPERED.ar, en: ok ? 'Match' : LABELS.errors.TAMPERED.en };
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['accountant', 'acc_mgr', 'fin_mgr', 'admin', 'executive', 'sales', 'operations'];
const canIssue = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

function sleepSync(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { /* noop */ } }
let ready = false;
// DDL تحت التزامن: عملية تانية ممكن تكون بتكتب في نفس اللحظة → استنى وأعد المحاولة بدل ما نرمي قفل
function ddlWithRetry(sql) {
  for (let attempt = 1; ; attempt++) {
    try { D.db.exec(sql); return; }
    catch (e) {
      if (attempt >= 5 || !/busy|locked/i.test(String((e && e.message) || ''))) throw e;
      sleepSync(25 * attempt);
    }
  }
}
function ensure() {
  if (ready) return;
  db();
  try { D.db.exec('PRAGMA busy_timeout = 4000'); } catch (e) { console.error('ereceipt busy_timeout: ' + (e && e.message)); }
  ddlWithRetry(`CREATE TABLE IF NOT EXISTS ereceipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number TEXT NOT NULL UNIQUE, party TEXT NOT NULL, amount REAL NOT NULL,
    currency TEXT, method TEXT, paid_at TEXT, operation TEXT, invoice TEXT,
    note TEXT, checksum TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'ISSUED',
    created_at TEXT, created_by TEXT)`);
  // عدّاد الشهر: صف واحد لكل شهر، بيتزوّد جوه المعاملة. مفيش صفوف بتتزرع — بيتعمل عند أول إصدار.
  ddlWithRetry(`CREATE TABLE IF NOT EXISTS receipt_counters (
    ym TEXT PRIMARY KEY,
    seq INTEGER NOT NULL,
    updated_at TEXT)`);
  try { ddlWithRetry('CREATE INDEX IF NOT EXISTS ereceipts_party ON ereceipts(party, paid_at)'); } catch (e) { console.error('ereceipt index: ' + (e && e.message)); }
  ready = true;
}

// الطرف من الجلسة لو المستخدم طرف، وإلا لازم يكون طرف مسجّل فعلًا — مفيش طرف حر من البودي
function resolveParty(u, wanted) {
  const session = u && u.party ? String(u.party).trim() : '';
  if (session) return session;
  const code = String(wanted || '').trim();
  if (!code) return '';
  let row = null;
  try { row = D.db.prepare('SELECT code FROM parties WHERE code=?').get(code); } catch (e) { row = null; }
  return row ? code : null;
}

function ymOf(atIso) {
  const d = new Date(atIso || Date.now());
  return String(d.getUTCFullYear()) + String(d.getUTCMonth() + 1).padStart(2, '0');
}

// أول إيصال في الشهر: نبدأ من أعلى رقم موجود فعلًا (قاعدة قديمة أو صفوف اتزرعت قبل العدّاد)
function seedSeq(ym) {
  try {
    const row = D.db.prepare("SELECT MAX(CAST(substr(number, 11) AS INTEGER)) AS m FROM ereceipts WHERE number LIKE ?").get('RC-' + ym + '-%');
    return num(row && row.m, 0) + 1;
  } catch (e) { console.error('ereceipt seed: ' + (e && e.message)); return 1; }
}

// زوّد عدّاد الشهر وارجع الرقم — الزيادة نفسها عبارة واحدة ذرّية (UPDATE/INSERT ... RETURNING)،
// فكونكشنين بيصدروا في نفس اللحظة بياخدوا رقمين مختلفين مهما كان ترتيب القراءة.
function nextSeq(atIso) {
  ensure();
  const ym = ymOf(atIso);
  const now = new Date().toISOString();
  const have = D.db.prepare('SELECT seq FROM receipt_counters WHERE ym=?').get(ym);
  if (have) {
    const r = D.db.prepare('UPDATE receipt_counters SET seq = seq + 1, updated_at=? WHERE ym=? RETURNING seq').get(now, ym);
    return num(r && r.seq, num(have.seq, 0) + 1);
  }
  try {
    const r = D.db.prepare('INSERT INTO receipt_counters (ym, seq, updated_at) VALUES (?,?,?) RETURNING seq').get(ym, seedSeq(ym), now);
    return num(r && r.seq, 1);
  } catch (e) {
    // كونكشن تاني حط العدّاد في نفس اللحظة → نزوّد على الموجود
    const r = D.db.prepare('UPDATE receipt_counters SET seq = seq + 1, updated_at=? WHERE ym=? RETURNING seq').get(now, ym);
    return num(r && r.seq, 1);
  }
}

// معاملة كتابة واحدة: العدّاد والإيصال مع بعض، أو مفيش حاجة
function withWriteTx(fn) {
  let owns = false;
  try { D.db.exec('BEGIN IMMEDIATE'); owns = true; } catch (e) { owns = false; }  // فيه معاملة مفتوحة أصلًا؟ نمشي عليها
  try {
    const out = fn();
    if (owns) D.db.exec('COMMIT');
    return out;
  } catch (e) {
    if (owns) { try { D.db.exec('ROLLBACK'); } catch (e2) { console.error('ereceipt rollback: ' + (e2 && e2.message)); } }
    throw e;
  }
}

const TRANSIENT = /busy|locked|UNIQUE constraint failed: ereceipts\.number/i;

// إصدار إيصال: تحقق الأول (من غير ما نلمس العدّاد)، وبعدين عدّاد + إدراج في معاملة واحدة.
// تعارض نادر (قفل أو رقم مكرر) → محاولة تانية، مش 500 للمستخدم.
function issueReceipt(payment, opts) {
  const v = validatePayment(payment);
  if (!v.ok) return { ok: false, code: v.code, ar: v.ar, en: v.en };
  const at = String((opts && opts.at) || new Date().toISOString());
  let last = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return withWriteTx(() => {
        const seq = nextSeq(at);
        const built = buildReceipt(payment, { at, seq });
        if (!built.ok) { const err = Object.assign(new Error(built.ar), { status: 400, code: built.code, soft: true }); throw err; }
        D.db.prepare(`INSERT INTO ereceipts (number, party, amount, currency, method, paid_at, operation, invoice, note, checksum, state, created_at, created_by)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(built.number, built.party, built.amount, built.currency, built.method, built.paid_at, built.operation || null, built.invoice || null, built.note || '', built.checksum, 'ISSUED', new Date().toISOString(), String((opts && opts.by) || ''));
        return built;
      });
    } catch (e) {
      last = e;
      if (e && e.soft) throw e;
      if (!TRANSIENT.test(String((e && e.message) || ''))) throw e;
      sleepSync(15 * attempt);
    }
  }
  throw last;
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'ereceipts') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canIssue(u)) throw forbid('الإيصالات للحسابات والمبيعات والإدارة');

  if (p[1] === 'issue' && method === 'POST') {
    const b = (await readBody(req, 20000)) || {};
    const at = String(b.paid_at || new Date().toISOString());
    const party = resolveParty(u, b.party);
    if (party === null) throw bad(LABELS.errors.UNKNOWN_PARTY.ar);
    const built = issueReceipt(Object.assign({}, b, { party }), { at, by: u.username || '' });
    if (!built.ok) throw bad(built.ar);
    D.audit(u.username, 'ereceipt_issue', 'ereceipts', built.number, { party: built.party, amount: built.amount, method: built.method });
    return send(res, 200, built), true;
  }

  if (p[1] === 'verify' && (method === 'GET' || method === 'POST')) {
    const b = method === 'POST' ? ((await readBody(req, 20000)) || {}) : {};
    const url = new URL('http://x' + String(req.url || ''));
    const number = String(b.number || url.searchParams.get('number') || '').trim().toUpperCase();
    if (!number) throw bad('اكتب رقم الإيصال');
    const row = D.db.prepare('SELECT * FROM ereceipts WHERE number=?').get(number);
    if (!row) throw nf('الإيصال غير موجود');
    const v = verifyReceipt(row);
    return send(res, 200, { number, state: row.state, verify: v, receipt: row }), true;
  }

  if (p[1] === 'void' && method === 'POST') {
    if (['accountant', 'acc_mgr', 'fin_mgr', 'admin', 'executive'].indexOf(String(u.role || '')) < 0) throw forbid('إلغاء الإيصال للحسابات أو الإدارة');
    const b = (await readBody(req, 20000)) || {};
    const number = String(b.number || '').trim().toUpperCase();
    if (!number) throw bad('اكتب رقم الإيصال');
    const row = D.db.prepare('SELECT * FROM ereceipts WHERE number=?').get(number);
    if (!row) throw nf('الإيصال غير موجود');
    D.db.prepare("UPDATE ereceipts SET state='VOID' WHERE number=?").run(number);
    D.audit(u.username, 'ereceipt_void', 'ereceipts', number, { reason: String(b.reason || '').slice(0, 200) });
    return send(res, 200, { ok: true, number, state: 'VOID', state_ar: LABELS.states.VOID.ar, state_en: LABELS.states.VOID.en }), true;
  }

  if (p[1] === 'list' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const party = url.searchParams.get('party') || '';
    const rows = party
      ? D.db.prepare('SELECT * FROM ereceipts WHERE party=? ORDER BY id DESC LIMIT 200').all(party)
      : D.db.prepare('SELECT * FROM ereceipts ORDER BY id DESC LIMIT 200').all();
    return send(res, 200, { count: rows.length, rows }), true;
  }

  return false;
}

module.exports = { LABELS, receiptNo, checksum, canonical, validatePayment, buildReceipt, verifyReceipt, resolveParty, nextSeq, issueReceipt, ymOf, ensure, route, canIssue };
