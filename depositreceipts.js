'use strict';
// depositreceipts.js — UJ-DEP-29 (2026-12-22): إيصال ديبوزيت (عربون) للعميل كمستند مرقّم.
//   قبل كده كان فيه إشعار بالمبلغ (depositnotice.js) بيقول «مالوش أثر مالي» — يعني العميل ماعندهوش
//   إيصال استلام لفلوس دفعها. الإيصال هنا **مستند استلام** لتحصيل مسجّل ومعتمد بالفعل:
//     • مش حركة فلوس جديدة: مفيش قيد جديد في الدفتر ومفيش مبلغ بيتحسب مرتين — التحصيل موجود في ledger.
//     • مربوط بحركة تحصيل واحدة (ledger_code) بفهرس فريد: مفيش إيصالين لنفس التحصيل.
//     • المبلغ الإجمالي أو جزء منه، بشرط ما يعديش صافي التحصيل.
//     • الإلغاء بالبطلان بسبب (مفيش حذف ولا تعديل).
//     • بيانات الاختبار متوسمة is_test، وكل قراءة بمفتاح db.js الوحيد TEST_FILTER_SQL.
//   GET  /api/deposit-receipts?party=&from=&to=
//   GET  /api/deposit-receipts?pickable=1&party=&limit=&offset=   ← الحركات المؤهلة لإصدار إيصال (نفس فلتر الإصدار، بالسيرفر)
//   GET  /api/deposit-receipts/<code>
//   POST /api/deposit-receipts            { ledger_code, amount?, ref_no?, note?, received_by?, at? }
//   POST /api/deposit-receipts/<code>/void { reason }
const D = require('./db');
const RT = require('./receipttext');   // lang: عربي للعميل العربي، وإنجليزي+عربي لو العميل طلب إنجليزي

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
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };

let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS deposit_receipts(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    ledger_code TEXT NOT NULL UNIQUE,
    party TEXT NOT NULL,
    party_name TEXT,
    operation TEXT,
    currency TEXT,
    amount REAL NOT NULL DEFAULT 0,
    method TEXT,
    received_at TEXT NOT NULL,
    received_by TEXT,
    ref_no TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'صادرة',
    void_reason TEXT,
    void_by TEXT,
    void_at TEXT,
    created_by TEXT,
    created_at TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS deposit_receipts_party ON deposit_receipts(party, received_at);`);
  _ok = true;
}

function partyName(code) { try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(String(code || '')); return (p && p.name) || String(code || ''); } catch (e) { return String(code || ''); } }

function nextCode(date) {
  const y = String(date || today()).slice(0, 4); const pre = 'DR-' + y + '-';
  // CODE-SEQUENCE-COLLIDES-ACROSS-TEST-AND-REAL (١ يناير ٢٠٢٧): الترقيم لازم يشوف كل الصفوف —
  //   صفوف الاختبار كمان. قراءة مفلترة بعلامة الجلسة بتخفي النوع التاني ⇒ نفس الكود ⇒ UNIQUE.
  const _uf = (typeof D.withTest === 'function') ? D.withTest : (fn) => fn();
  const r = _uf(() => D.db.prepare('SELECT code FROM deposit_receipts WHERE code LIKE ? ORDER BY id DESC LIMIT 1').get(pre + '%'));
  const n = r ? (parseInt(String(r.code).slice(pre.length), 10) || 0) : 0;
  return pre + String(n + 1).padStart(4, '0');
}

function view(code) {
  ensure();
  const r = D.db.prepare('SELECT * FROM deposit_receipts WHERE code=?').get(String(code || ''));
  if (!r) return null;
  return {
    code: r.code, ledger_code: r.ledger_code, party: r.party, party_name: r.party_name || partyName(r.party),
    operation: r.operation || null, currency: r.currency || 'جنيه', amount: r2(r.amount), method: r.method || null,
    received_at: r.received_at, received_by: r.received_by || null, ref_no: r.ref_no || null, note: r.note || null,
    status: r.status, void_reason: r.void_reason || null, void_by: r.void_by || null, void_at: r.void_at || null,
    created_by: r.created_by || null, created_at: r.created_at || null, is_test: Number(r.is_test || 0) ? 1 : 0,
  };
}

function list(q) {
  ensure();
  const o = q || {}; const party = String(o.party || '').trim(); const from = String(o.from || '').slice(0, 10); const to = String(o.to || '').slice(0, 10);
  let sql = 'SELECT * FROM deposit_receipts WHERE 1=1' + NO_TEST('deposit_receipts'); const args = [];
  if (party) { sql += ' AND party=?'; args.push(party); }
  if (from) { sql += ' AND received_at>=?'; args.push(from); }
  if (to) { sql += ' AND received_at<=?'; args.push(to); }
  sql += ' ORDER BY received_at DESC, id DESC LIMIT 500';
  const st = D.db.prepare(sql);
  const rows = st.all.apply(st, args).map((r) => view(r.code));
  const total = rows.filter((r) => r.status !== 'ملغاة').reduce((a, r) => r2(a + r.amount), 0);
  return { rows, totals: { amount: total, count: rows.length }, count: rows.length };
}

// ---------------------------------------------------------------------------
// قاعدة «الحركة دي تاخد إيصال؟» — مصدر واحد بس (2026-12-22، طلب main):
// كانت الشاشة بتقرا GET /api/ledger?limit=200 وتفلتر في المتصفح، فحركة معتمدة
// من ٣ شهور ماكانتش بتظهر ومش بيتصدر لها إيصال. الفلتر بقى هنا مرة واحدة،
// والمسارين (الإصدار و?pickable=1) بيقروا منه: الشرط مكتوب ثابتة تحت، والتحقق
// وقت الإصدار بيستخدم نفس الثابتات — فاللي ?pickable=1 بيرجّعه هو اللي الإصدار
// هيقبله بالظبط (وفي test/uj-dep-29 فيه فحص بيقارن الاتنين صف صف).
const COLLECT = { type: 'تحصيل من عميل', approved: 'معتمد', voided: 'نعم' };
const q1 = (v) => "'" + String(v).replace(/'/g, "''") + "'";
const PICK_WHERE = "COALESCE(type,'')=" + q1(COLLECT.type)
  + " AND COALESCE(review,'')=" + q1(COLLECT.approved)
  + " AND COALESCE(void,'')<>" + q1(COLLECT.voided)
  + " AND NOT EXISTS (SELECT 1 FROM deposit_receipts dr WHERE dr.ledger_code=ledger.code)";
function collectWhy(l) {
  if (String((l && l.type) || '') !== COLLECT.type) return 'الإيصال بيتسجل على تحصيل من عميل بس';
  if (String((l && l.void) || '') === COLLECT.voided) return 'حركة التحصيل ملغاة — مفيش إيصال عليها';
  if (String((l && l.review) || '') !== COLLECT.approved) return 'التحصيل لسه مااتعتمدش — الإيصال بعد الاعتماد بس';
  return null;
}
const pickRow = (l) => ({
  ledger_code: l.code, date: l.date || null, party: l.party || null, party_name: partyName(l.party),
  operation: l.operation || null, net: r2(l.net), currency: l.currency || 'جنيه', method: l.method || null, ref_no: l.ref_no || null,
});
// الحركات المؤهلة لإصدار إيصال — معتمدة · مش ملغاة · تحصيل من عميل · ملهاش إيصال
function pickable(q) {
  ensure();
  const o = q || {};
  const lim = Math.min(Math.max(parseInt(o.limit, 10) || 50, 1), 200);
  const off = Math.max(parseInt(o.offset, 10) || 0, 0);
  const party = String(o.party || '').trim(); const from = String(o.from || '').slice(0, 10); const to = String(o.to || '').slice(0, 10);
  let where = ' WHERE ' + PICK_WHERE + NO_TEST('ledger', 'ledger');
  const args = [];
  if (party) { where += ' AND party=?'; args.push(party); }
  if (from) { where += ' AND date>=?'; args.push(from); }
  if (to) { where += ' AND date<=?'; args.push(to); }
  const st = D.db.prepare('SELECT code,date,party,operation,net,currency,method,ref_no FROM ledger' + where + ' ORDER BY date DESC, code DESC LIMIT ? OFFSET ?');
  const rows = st.all.apply(st, args.concat([lim, off])).map(pickRow);
  const stc = D.db.prepare('SELECT COUNT(*) c FROM ledger' + where);
  const total = (stc.get.apply(stc, args) || {}).c || 0;
  return { rows, count: rows.length, total: Number(total), limit: lim, offset: off };
}

// إصدار إيصال استلام لتحصيل معتمد — مش بينشئ حركة فلوس ولا قيد
function create(input, u) {
  // ٢٨ ديسمبر ٢٠٢٦: بوابة تصنيف الطرف على إيصال الديبوزيت
  try { require('./invoices').assertMoneyAllowed(input && (input.client || input.party)); } catch (e) { if (e && e.code) throw e; }
  ensure();
  const b = input || {};
  const lc = String(b.ledger_code || b.ledger || '').trim();
  if (!lc) throw bad('اختار حركة التحصيل اللي الإيصال بيتسجل عليها');
  const l = D.db.prepare('SELECT * FROM ledger WHERE code=?').get(lc);
  if (!l) throw nf('حركة التحصيل غير موجودة');
  const why = collectWhy(l);   // نفس شرط PICK_WHERE — مفيش فلتر مكتوب مرتين
  if (why) throw bad(why);
  const exists = D.db.prepare('SELECT code FROM deposit_receipts WHERE ledger_code=?').get(lc);
  if (exists) throw bad('التحصيل ده ليه إيصال بالفعل (' + exists.code + ')');
  const net = r2(l.net);
  const amount = r2(b.amount == null || b.amount === '' ? net : b.amount);
  if (!(amount > 0)) throw bad('مبلغ الإيصال يجب أن يكون أكبر من صفر');
  if (amount > net + 0.009) throw bad('مبلغ الإيصال أكبر من صافي التحصيل (' + net + ')');
  const at = String(b.at || l.date || today()).slice(0, 10);
  const cur = String(l.currency || 'جنيه');
  let code = null;
  D.tx(() => {
    code = nextCode(at);
    D.db.prepare('INSERT INTO deposit_receipts(code,ledger_code,party,party_name,operation,currency,amount,method,received_at,received_by,ref_no,note,status,created_by,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, lc, String(l.party), partyName(l.party), l.operation ? String(l.operation) : null, cur, amount, l.method ? String(l.method) : null,
        at, b.received_by ? String(b.received_by).slice(0, 80) : WHO(u), b.ref_no ? String(b.ref_no).slice(0, 80) : (l.ref_no || null),
        b.note ? String(b.note).slice(0, 300) : null, 'صادرة', WHO(u), D.now(), TESTF());
    // مفيش MEV.record هنا بقصد: الإيصال مستند استلام لحركة موجودة — تسجيله كحركة فلوس كان هيحسب المبلغ مرتين.
    D.audit(WHO(u), 'deposit_receipt_create', 'deposit_receipts', code, { ledger: lc, party: l.party, amount, currency: cur });
  });
  return view(code);
}

function voidNote(code, input, u) {
  ensure();
  const v = view(code);
  if (!v) throw nf('الإيصال غير موجود');
  if (v.status === 'ملغاة') throw bad('الإيصال ملغى بالفعل');
  const reason = String((input && (input.reason || input.note)) || '').trim().slice(0, 300);
  if (reason.length < 3) throw bad('اكتب سبب الإلغاء');
  // ١ يناير ٢٠٢٧ (قرار main): الإيصال مربوط بحركة تحصيل واحدة — إلغاء الإيصال لازم يلغي التحصيل نفسه.
  //   قبل كده التحصيل كان بيفضل حي: إيصال ملغى في إيد العميل وفلوس لسه محسوبة في الكشف والدفتر.
  //   نفس نمط إلغاء إيصال الدفع (paymentreceipts.voidReceipt) وإلغاء دفعة الفاتورة (invoices.js).
  const lc = String(v.ledger_code || '').trim();
  if (!lc) throw bad('الإيصال مش مربوط بحركة تحصيل — راجع الدفتر قبل الإلغاء');
  let ledgerOut = null;
  D.tx(() => {
    const l = D.db.prepare("SELECT code, COALESCE(void,'') AS v FROM ledger WHERE code=?").get(lc);
    if (!l) throw bad('حركة التحصيل (' + lc + ') مش موجودة في الدفتر — الإلغاء اتوقف عشان الكشف والدفتر يفضلوا متطابقين');
    const already = String(l.v).trim() === 'نعم';
    if (!already) D.db.prepare("UPDATE ledger SET void='نعم', notes=COALESCE(notes,'')||' — ملغى: '||? WHERE code=?").run(reason, lc);
    ledgerOut = { code: lc, already_void: already };
    D.db.prepare("UPDATE deposit_receipts SET status='ملغاة', void_reason=?, void_by=?, void_at=? WHERE code=?").run(reason, WHO(u), D.now(), String(code));
    D.audit(WHO(u), 'deposit_receipt_void', 'deposit_receipts', String(code), { reason, amount: v.amount, ledger: lc, ledger_void: !already });
  });
  // القيد بقى ملغي — كاش الكومبيوت يتبدّل عشان كشف الحساب مايفضلش يعرض التحصيل الملغي
  try { D.bump(); } catch (e) { try { require('./procsafe').note('bump_failed', e, { where: 'depositreceipts.js:voidNote' }); } catch (x) { console.error('depositreceipts: D.bump() فشل بعد الإلغاء — الكشف ممكن يفضل قديم: ' + ((e && e.message) || e)); } }
  return Object.assign(view(code) || {}, { ledger: ledgerOut });
}

const READ = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'reviewer', 'operations', 'ops_mgr', 'sales'];
const WRITE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];

// text(code|row, opts) — سطور طباعة الإيصال بلغة العميل (نص بس، مفيش أي حساب)
function text(codeOrRow, opts) {
  const r = (typeof codeOrRow === 'object' && codeOrRow) ? codeOrRow : view(codeOrRow);
  if (!r) return [];
  return RT.render(r, Object.assign({ kind: 'deposit' }, opts || {}));
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad: badFn, nf: nfFn } = ctx;
  if (p[0] !== 'deposit-receipts') return false;
  const role = String((u && u.role) || '');
  if (!READ.includes(role)) throw forbid('إيصالات الديبوزيت للحسابات والإدارة والتشغيل');
  if (method === 'GET' && !p[1]) {
    const q = (k) => (url && url.searchParams.get(k)) || null;
    if (q('pickable')) return send(res, 200, pickable({ party: q('party'), from: q('from'), to: q('to'), limit: q('limit'), offset: q('offset') })), true;
    return send(res, 200, list({ party: q('party'), from: q('from'), to: q('to') })), true;
  }
  if (method === 'GET' && p[1]) { const v = view(decodeURIComponent(p[1])); if (!v) throw nfFn('الإيصال غير موجود'); return send(res, 200, v), true; }
  if (method === 'POST' && !p[1]) {
    if (!WRITE.includes(role)) throw forbid('إصدار إيصال ديبوزيت للحسابات والإدارة');
    return send(res, 200, create(await readBody(req), u)), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'void') {
    if (!WRITE.includes(role)) throw forbid('إلغاء إيصال الديبوزيت للحسابات والإدارة');
    return send(res, 200, voidNote(decodeURIComponent(p[1]), await readBody(req), u)), true;
  }
  throw nfFn('المسار غير موجود');
}

module.exports = { ensure, create, view, list, voidNote, pickable, collectWhy, text, PICK_WHERE, route, READ, WRITE };
