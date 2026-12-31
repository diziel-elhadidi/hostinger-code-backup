'use strict';
// ============================================================================
// paymentreceipts.js — إيصالات الدفع (2026-12-23 · قرار محمد 231483220)
//   مستند مرقّم لكل مبلغ بيوصل من عميل، بحالة واضحة: draft · pending · approved · rejected · void.
//   القواعد:
//     • رقم الإيصال تسلسلي ذري PR-YYYY-NNNNNN — مفيش فجوات ومفيش تكرار تحت أي تزاحم (عدّاد + UNIQUE).
//     • الاعتماد للمحاسب أو admin/executive بس. الاعتماد بيكتب قيد «تحصيل من عميل» في الدفتر بحالة معتمد —
//       ومنه المستحق على العميل بيقل، وclient_credits وpaygate.paidFor وبوابة الائتمان بيقروا الرقم الجديد
//       من نفس المصدر (مفيش حساب تاني موازي).
//     • الرفض بسبب إجباري، والإيصال بيفضل في السجل بحالة rejected — مش بيتشال.
//     • إلغاء إيصال معتمد بسبب إجباري: القيد بيتعلم void='نعم' فيرجع المستحق زي ما كان. مفيش حذف نهائي.
//     • اعتماد مرتين ممنوع.
//   GET  /api/payment-receipts?client=&status=&method=&from=&to=
//   GET  /api/payment-receipts/<receipt_no>
//   POST /api/payment-receipts                     { client_id, amount, method, reference?, received_at?, note?, attachment_doc_id?, status? }
//   POST /api/payment-receipts/<receipt_no>/approve
//   POST /api/payment-receipts/<receipt_no>/reject { reason }
//   POST /api/payment-receipts/<receipt_no>/void   { reason }
// ============================================================================
const D = require('./db');
const RT = require('./receipttext');   // lang: عربي للعميل العربي، وإنجليزي+عربي لو العميل طلب إنجليزي
const M = require('./meta');   // BASE_CUR — عملة الأساس (EGP) مش النص العربي

const METHODS = ['cash', 'bank_transfer', 'instapay', 'cheque', 'wallet'];
const STATUSES = ['draft', 'pending', 'approved', 'rejected', 'void'];
const NEEDS_REF = ['bank_transfer', 'cheque', 'instapay'];
const READ = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'reviewer'];
const CREATE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'operations'];
const APPROVE = ['admin', 'executive', 'accountant', 'acc_mgr'];
const VOID = ['admin', 'executive', 'accountant', 'acc_mgr'];

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const today = () => String(D.now() || new Date().toISOString()).slice(0, 10);
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
// ٢٨ ديسمبر ٢٠٢٦ (UI-144-PRCREATE-NULL — السبب الجذري): علامة التيست لازم تمشي مع الفلتر نفسه.
//   الكود كان بيحط is_test=1 لمجرد إننا في بيئة تيست، وفلتر العلامات بيخفي صفوف is_test من القراءة —
//   فالصف يتكتب ويختفي عن قارئه (create ترجّع null والعميل يشوف «تعذر التسجيل» مع إن المطالبة اتسجلت).
//   الصح: علّم الصف كتيست **بس** لما الفلتر شغال فعلًا؛ لو الفلتر مقفول، الصف عادي ومرئي زي أي صف.
const TESTF = () => {
  try {
    if (typeof D.testFilterOn === 'function' && !D.testFilterOn()) return 0;
    return (typeof D.isTestEnv === 'function' && D.isTestEnv()) ? 1 : 0;
  } catch (e) { return 0; }
};
const NO_TEST = (tbl, alias) => {
  try {
    if (typeof D.isTestEnv === 'function' && D.isTestEnv()) return '';
    if (typeof D.testFilterOn === 'function' && !D.testFilterOn()) return '';
    if (typeof D.hasTestCol === 'function' && !D.hasTestCol(tbl)) return '';
    const a = alias || tbl;
    return ' AND (' + String(D.TEST_FILTER_SQL || "CAST(ifnull(is_test,'0') AS INTEGER)=0").replace(/\bis_test\b/g, a + '.is_test') + ') ';
  } catch (e) { return ''; }
};
const err = (status, msg) => { const e = new Error(msg); e.status = status; return e; };

let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS payment_receipts(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_no TEXT NOT NULL UNIQUE,
    client_id TEXT NOT NULL,
    client_name TEXT,
    amount REAL NOT NULL DEFAULT 0,
    method TEXT NOT NULL,
    reference TEXT,
    received_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_by TEXT,
    created_at TEXT,
    approved_by TEXT,
    approved_at TEXT,
    reject_reason TEXT,
    void_reason TEXT,
    void_by TEXT,
    void_at TEXT,
    note TEXT,
    attachment_doc_id TEXT,
    ledger_code TEXT,
    operation TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS payment_receipts_client ON payment_receipts(client_id, received_at);
  CREATE INDEX IF NOT EXISTS payment_receipts_status ON payment_receipts(status);
  CREATE TABLE IF NOT EXISTS payment_receipt_counters(year TEXT PRIMARY KEY, seq INTEGER NOT NULL DEFAULT 0);`);
  try { D.db.exec('ALTER TABLE payment_receipts ADD COLUMN operation TEXT'); } catch (e) { /* موجود */ }
  // CLIENT-CHEQUE-PAYMENTS (بند فلوس ٤): تفاصيل الشيك جزء من الإيصال نفسه — رقم الشيك والبنك وتاريخ الاستحقاق.
  for (const c of ['cheque_no', 'bank', 'cheque_date']) { try { D.db.exec('ALTER TABLE payment_receipts ADD COLUMN ' + c + ' TEXT'); } catch (e) { /* موجود */ } }
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:١٥م): ربط صريح ببند غرامة — الإيصال بيقفل البند اللي هو مكتوب عليه بس
  try { D.db.exec('ALTER TABLE payment_receipts ADD COLUMN penalty_ref TEXT'); } catch (e) { /* موجود */ }
  // PAYMENT-IDEMPOTENCY: مفتاح الطلب على الإيصال نفسه — نفس المفتاح لنفس العميل = نفس الإيصال.
  //   نفس نمط دفعات الفواتير (invoices.js:594 invoice_payments.idem_key) — مصدر واحد للفكرة.
  try { D.db.exec('ALTER TABLE payment_receipts ADD COLUMN idem_key TEXT'); } catch (e) { /* موجود */ }
  try { D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_pr_idem ON payment_receipts(client_id, idem_key) WHERE idem_key IS NOT NULL'); } catch (e) { /* موجود */ }
  _ok = true;
}

// رقم تسلسلي ذري — العدّاد جوه معاملة واحدة، وUNIQUE على العمود ظهر تاني كضمان
function nextNo(date) {
  const y = String(date || today()).slice(0, 4);
  let seq = 0;
  D.tx(() => {
    D.db.prepare('INSERT OR IGNORE INTO payment_receipt_counters(year,seq) VALUES(?,0)').run(y);
    D.db.prepare('UPDATE payment_receipt_counters SET seq=seq+1 WHERE year=?').run(y);
    const r = D.db.prepare('SELECT seq FROM payment_receipt_counters WHERE year=?').get(y);
    seq = r ? N(r.seq) : 0;
  });
  if (!(seq > 0)) throw err(500, 'تعذر توليد رقم إيصال');
  return 'PR-' + y + '-' + String(seq).padStart(6, '0');
}

function clientName(code) {
  try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(String(code || '')); return (p && p.name) || String(code || ''); } catch (e) { return String(code || ''); }
}
function partyExists(code) {
  try { return !!D.db.prepare('SELECT 1 AS x FROM parties WHERE code=?').get(String(code || '')); } catch (e) { return false; }
}

// عملة القيد = عملة النقلة لو الإيصال مربوط بنقلة (وإلا عملة الأساس) — عشان paidgate يطابق بنفس العملة
function opCur(opCode) {
  const c = String(opCode || '').trim();
  if (!c) return M.BASE_CUR;
  try { const r = D.db.prepare('SELECT c_cur FROM operations WHERE code=?').get(c); const v = r && String(r.c_cur || '').trim(); return v || M.BASE_CUR; } catch (e) { return M.BASE_CUR; }
}

function view(no) {
  ensure();
  // ٢٨ ديسمبر ٢٠٢٦: في بيئة التيست كل البيانات تيست، فلازم تتقرا — القراءة المفلترة كانت بتخفي
  //   الإيصال عن شاشته وعن مسار الاعتماد/الرفض (404 «الإيصال غير موجود» على إيصال لسه متسجل).
  const _q = () => D.db.prepare('SELECT * FROM payment_receipts WHERE receipt_no=?').get(String(no || ''));
  const r = (typeof D.isTestEnv === 'function' && D.isTestEnv() && typeof D.withTest === 'function') ? D.withTest(_q) : _q();
  if (!r) return null;
  return {
    receipt_no: r.receipt_no, client_id: r.client_id, client_name: r.client_name || clientName(r.client_id),
    amount: r2(r.amount), method: r.method, reference: r.reference || null, received_at: r.received_at,
    status: r.status, created_by: r.created_by || null, created_at: r.created_at || null,
    approved_by: r.approved_by || null, approved_at: r.approved_at || null,
    reject_reason: r.reject_reason || null, void_reason: r.void_reason || null, void_by: r.void_by || null, void_at: r.void_at || null,
    note: r.note || null, attachment_doc_id: r.attachment_doc_id || null, ledger_code: r.ledger_code || null, operation: r.operation || null,
    cheque_no: r.cheque_no || null, bank: r.bank || null, cheque_date: r.cheque_date || null,
    is_test: N(r.is_test) ? 1 : 0, penalty_ref: r.penalty_ref || null,
  };
}

function list(q) {
  ensure();
  const o = q || {};
  const client = String(o.client || o.client_id || '').trim();
  const status = String(o.status || '').trim();
  const method = String(o.method || '').trim();
  const from = String(o.from || '').slice(0, 10), to = String(o.to || '').slice(0, 10);
  let sql = 'SELECT * FROM payment_receipts WHERE 1=1' + NO_TEST('payment_receipts');
  const args = [];
  if (client) { sql += ' AND client_id=?'; args.push(client); }
  if (status) { sql += ' AND status=?'; args.push(status); }
  if (method) { sql += ' AND method=?'; args.push(method); }
  if (from) { sql += ' AND received_at>=?'; args.push(from); }
  if (to) { sql += ' AND received_at<=?'; args.push(to); }
  sql += ' ORDER BY received_at DESC, id DESC LIMIT 500';
  const rows = D.db.prepare(sql).all(...args).map((r) => view(r.receipt_no));
  const pending = D.db.prepare("SELECT COUNT(*) AS c FROM payment_receipts WHERE status='pending'" + NO_TEST('payment_receipts')).get();
  return { rows, pending_count: N(pending && pending.c), total: rows.length };
}

// إنشاء — الأوبريشن أو المحاسب. الحالة pending افتراضيًا، أو draft لو طلبها صراحةً.
function create(input, u, idemIn) {
  ensure();
  const b = input || {};
  // PAYMENT-IDEMPOTENCY (بند فلوس): نفس الطلب = نفس المفتاح. المفتاح من الهيدر أو من البودي.
  //   قبل كده كل POST كان بيعمل إيصال جديد برقم جديد ⇒ إعادة إرسال = تحصيلين في الدفتر بعد الاعتماد.
  const idem = String(idemIn == null ? (b.idempotency_key == null ? '' : b.idempotency_key) : idemIn).trim().slice(0, 120) || null;
  // القراءة لازم تشوف صفوف التيست (نفس سبب view(): فلتر العلامة بيخفي الصف اللي لسه اتكتب)
  const _read1 = (sql, ...a) => { const q = () => D.db.prepare(sql).get(...a); return (typeof D.withTest === 'function') ? D.withTest(q) : q(); };
  const _byKey = () => {
    try { return _read1('SELECT * FROM payment_receipts WHERE client_id=? AND idem_key=?', String(b.client_id || b.client || '').trim(), idem); } catch (e) { return null; }
  };
  const _replay = (row) => { const v = view(row.receipt_no) || {}; v.duplicate = true; v.idempotency_key = idem; return v; };
  if (idem) { const dup = _byKey(); if (dup) return _replay(dup); }
  const client = String(b.client_id || b.client || '').trim();
  if (!client) throw err(400, 'العميل مطلوب');
  if (!partyExists(client)) throw err(400, 'العميل غير موجود: ' + client);
  const amount = r2(b.amount);
  if (!(amount > 0)) throw err(400, 'المبلغ لازم يكون أكبر من صفر');
  const method = String(b.method || '').trim();
  if (!METHODS.includes(method)) throw err(400, 'طريقة الدفع غير صحيحة: ' + (method || '—') + ' (المسموح: ' + METHODS.join(' · ') + ')');
  const reference = String(b.reference == null ? '' : b.reference).trim().slice(0, 120);
  if (NEEDS_REF.includes(method) && reference.length < 2) throw err(400, 'رقم المرجع إجباري للتحويل والشيك والإنستاباي');
  // 2026-12-23 (قرار محمد 231598169): صورة الإيصال تتحفظ في مركز المستندات (attachments) والإيصال
  // يشاور عليها بـattachment_doc_id. مفيش رفع مباشر على جدول الإيصالات.
  let attachId = null;
  if (b.attachment_doc_id != null && String(b.attachment_doc_id).trim() !== '') {
    const aid = Number(String(b.attachment_doc_id).trim());
    if (!(aid > 0)) throw err(400, 'معرّف مرفق غير صحيح');
    let found = false;
    try { found = !!D.db.prepare('SELECT 1 AS x FROM attachments WHERE id=?').get(aid); } catch (e) { found = false; }
    if (!found) throw err(400, 'المرفق مش موجود في مركز المستندات — ارفع الإيصال الأول واستخدم معرّفه');
    attachId = String(aid);
  }
  const receivedAt = String(b.received_at || today()).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedAt)) throw err(400, 'تاريخ الاستلام غير صحيح');
  // شيك: رقم الشيك والبنك إجباريين، وتاريخ الاستحقاق (ممكن يكون مؤجل) افتراضيًا تاريخ الاستلام.
  const cheque = { no: null, bank: null, date: null };
  if (method === 'cheque') {
    cheque.no = String(b.cheque_no || reference || '').trim().slice(0, 40);
    cheque.bank = String(b.bank || '').trim().slice(0, 80);
    if (!/^[A-Za-z0-9\u0660-\u0669-]{3,20}$/.test(String(cheque.no).replace(/[\u0660-\u0669]/g,function(d){return String(d.charCodeAt(0)-0x0660)}))) throw err(400, 'رقم الشيك إجباري (٣ حروف على الأقل)');
    if (cheque.bank.length < 2) throw err(400, 'اسم البنك إجباري للشيك');
    const cd = String(b.cheque_date || receivedAt).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cd)) throw err(400, 'تاريخ الشيك غير صحيح');
    cheque.date = cd;
  }
  const st0 = String(b.status || 'pending').trim();
  if (st0 !== 'pending' && st0 !== 'draft') throw err(400, 'الإيصال بيتعمل pending أو draft بس — الاعتماد مش من شاشة الإنشاء');
  let out = null;
  for (let attempt = 0; attempt < 5 && !out; attempt++) {
    const no = nextNo(receivedAt);
    try {
      D.db.prepare(`INSERT INTO payment_receipts(receipt_no,client_id,client_name,amount,method,reference,received_at,status,created_by,created_at,note,attachment_doc_id,operation,is_test,cheque_no,bank,cheque_date,penalty_ref,idem_key)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(no, client, clientName(client), amount, method, reference || null, receivedAt, st0,
        WHO(u), D.now(), String(b.note == null ? '' : b.note).trim().slice(0, 500) || null, (attachId || null),
        String(b.operation == null ? '' : b.operation).trim() || null, TESTF(),
        cheque.no || null, cheque.bank || null, cheque.date || null, String(b.penalty_ref == null ? '' : b.penalty_ref).trim() || null, idem);
      out = no;
    } catch (e) {
      const m = String(e && e.message);
      if (!/UNIQUE|constraint/i.test(m)) throw e;
      // تصادم على مفتاح الطلب = نفس الطلب اتسجل في نفس اللحظة ⇒ نرجّع اللي اتسجل، مش نعيد الترقيم
      if (idem && /idem/i.test(m)) { const dup = _byKey(); if (dup) return _replay(dup); }
      // تصادم رقم = نعيد المحاولة
    }
  }
  if (!out) throw err(500, 'تعذر حفظ الإيصال — رقم الإيصال اتصادم ٥ مرات');
  D.audit(WHO(u), 'payment_receipt_create', 'payment_receipts', out, { client, amount, method, status: st0, idem_key: idem });
  // من غير مفتاح: مفيش منع أعمى (ممكن يكون دفعين حقيقيين بنفس المبلغ) — بس مفيش سكوت.
  //   نفس (العميل · المبلغ · الطريقة · المرجع · التاريخ) خلال دقيقتين = احتمال تكرار، بيتعلّم في الرد ويتسجل.
  let possibleDup = null;
  if (!idem) {
    try {
      const twin = _read1(`SELECT receipt_no, created_at FROM payment_receipts
        WHERE client_id=? AND receipt_no<>? AND amount=? AND method=? AND received_at=?
          AND ifnull(reference,'')=? AND created_at IS NOT NULL
          AND (julianday('now') - julianday(created_at)) * 86400 <= 120
        ORDER BY id DESC LIMIT 1`, client, out, amount, method, receivedAt, reference);
      if (twin) {
        possibleDup = { receipt_no: twin.receipt_no, created_at: twin.created_at || null };
        D.audit(WHO(u), 'payment_receipt_possible_duplicate', 'payment_receipts', out, { client, amount, method, reference: reference || null, twin: twin.receipt_no });
      }
    } catch (e) { try { require('./procsafe').note('pr_dup_check_failed', e, { where: 'paymentreceipts.js:create' }); } catch (x) { } }
  }
  // ٢٨ ديسمبر ٢٠٢٦ (UI-144-PRCREATE-NULL): الصف بيتكتب بـis_test=1 في بيئة التيست، وفلتر العلامات بيخفي
  //   صفوف is_test من القراءة — فـview() مكانتش بتلاقي الصف اللي لسه اتكتب وcreate() كانت ترجّع null
  //   (الملف فيه الصف فعلًا: قِسته باتصال خام = ١). القراءة بعد الكتابة لازم تشوف كتابتها ⇒ withTest.
  const _readBack = () => { const v = view(out) || {}; if (possibleDup) v.possible_duplicate = possibleDup; if (idem) v.idempotency_key = idem; return v; };
  return (typeof D.withTest === 'function') ? D.withTest(_readBack) : _readBack();
}

// الاعتماد — للمحاسب أو admin/executive. بيكتب قيد تحصيل معتمد في الدفتر (مصدر المستحق الوحيد).
function approve(no, input, u) {
  ensure();
  const role = String((u && u.role) || '');
  if (!APPROVE.includes(role)) throw err(403, 'اعتماد إيصالات الدفع للمحاسب أو الإدارة فقط');
  const v = view(no);
  if (!v) throw err(404, 'الإيصال غير موجود');
  if (v.status === 'approved') throw err(400, 'الإيصال معتمد بالفعل — مفيش اعتماد مرتين');
  if (v.status === 'void') throw err(400, 'الإيصال ملغى — مفيش اعتماد');
  if (v.status === 'rejected') throw err(400, 'الإيصال مرفوض — اعمل إيصال جديد');
  if (!(v.amount > 0)) throw err(400, 'مبلغ الإيصال لازم يكون أكبر من صفر');
  let ledgerCode = null;
  D.tx(() => {
    const row = {
      date: v.received_at, type: 'تحصيل من عميل', party: v.client_id, net: v.amount, currency: opCur(v.operation),
      method: v.method, doc_no: v.receipt_no, review: 'معتمد',
      notes: 'إيصال دفع ' + v.receipt_no + (v.reference ? ' — مرجع ' + v.reference : ''),
    };
    if (v.operation) row.operation = v.operation;   // ربط التحصيل بالنقلة عشان paidFor وبوابة التسليم يشوفوه
    if (v.attachment_doc_id) row.attach = v.attachment_doc_id;
    const saved = D.insert('ledger', row, WHO(u));
    ledgerCode = saved && (saved.code || saved);
    D.db.prepare("UPDATE payment_receipts SET status='approved', approved_by=?, approved_at=?, ledger_code=? WHERE receipt_no=?")
      .run(WHO(u), D.now(), String(ledgerCode || ''), v.receipt_no);
    // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:١٥م): الإيصال اللي عليه penalty_ref بيقفل بنده — جوه نفس المعاملة،
    // والقيد بيتعمل هنا (نفس مسار الإيصال) زي أي تحصيل. جزئي ⇒ «محصّلة جزئيًا» بالباقي.
    if (v.penalty_ref) {
      require('./refundrule').collectPenalty(v.penalty_ref, v.receipt_no, v.amount, u);
    }
    D.audit(WHO(u), 'payment_receipt_approve', 'payment_receipts', v.receipt_no, { client: v.client_id, amount: v.amount, ledger: ledgerCode, method: v.method, penalty_ref: v.penalty_ref || null });
  });
  D.bump();
  return view(v.receipt_no);
}

// الرفض — سبب إجباري، والإيصال بيفضل في السجل
function reject(no, input, u) {
  ensure();
  const role = String((u && u.role) || '');
  if (!APPROVE.includes(role)) throw err(403, 'رفض إيصالات الدفع للمحاسب أو الإدارة فقط');
  const v = view(no);
  if (!v) throw err(404, 'الإيصال غير موجود');
  if (v.status === 'approved') throw err(400, 'الإيصال معتمد — الإلغاء بسبب هو المسار، مش الرفض');
  if (v.status === 'void') throw err(400, 'الإيصال ملغى');
  if (v.status === 'rejected') throw err(400, 'الإيصال مرفوض بالفعل');
  const reason = String((input && (input.reason || input.reject_reason)) || '').trim().slice(0, 300);
  if (reason.length < 3) throw err(400, 'سبب الرفض إجباري (٣ حروف على الأقل)');
  D.db.prepare("UPDATE payment_receipts SET status='rejected', reject_reason=? WHERE receipt_no=?").run(reason, v.receipt_no);
  D.audit(WHO(u), 'payment_receipt_reject', 'payment_receipts', v.receipt_no, { client: v.client_id, amount: v.amount, reason });
  D.bump();
  return view(v.receipt_no);
}

// الإلغاء — إيصال معتمد بس، بسبب إجباري، ويعكس الأثر المالي (القيد بيتعلم void)
function voidReceipt(no, input, u) {
  ensure();
  const role = String((u && u.role) || '');
  if (!VOID.includes(role)) throw err(403, 'إلغاء إيصال معتمد للمحاسب أو الإدارة فقط');
  const v = view(no);
  if (!v) throw err(404, 'الإيصال غير موجود');
  if (v.status === 'void') throw err(400, 'الإيصال ملغى بالفعل');
  if (v.status !== 'approved') throw err(400, 'الإلغاء لإيصال معتمد بس — الرفض للمعلّق');
  const reason = String((input && (input.reason || input.void_reason)) || '').trim().slice(0, 300);
  if (reason.length < 3) throw err(400, 'سبب الإلغاء إجباري (٣ حروف على الأقل)');
  D.tx(() => {
    D.db.prepare("UPDATE payment_receipts SET status='void', void_reason=?, void_by=?, void_at=? WHERE receipt_no=?")
      .run(reason, WHO(u), D.now(), v.receipt_no);
    if (v.ledger_code) {
      try { D.db.prepare("UPDATE ledger SET void='نعم', notes=COALESCE(notes,'')||' — ملغى: '||? WHERE code=?").run(reason, v.ledger_code); } catch (e) { throw err(500, 'تعذر عكس القيد: ' + (e && e.message)); }
    }
    D.audit(WHO(u), 'payment_receipt_void', 'payment_receipts', v.receipt_no, { client: v.client_id, amount: v.amount, ledger: v.ledger_code, reason });
  });
  D.bump();
  return view(v.receipt_no);
}

// text(no|row, opts) — سطور طباعة الإيصال بلغة العميل (نص بس، مفيش أي حساب)
function text(noOrRow, opts) {
  const r = (typeof noOrRow === 'object' && noOrRow) ? noOrRow : view(noOrRow);
  if (!r) return [];
  return RT.render(r, Object.assign({ kind: 'payment' }, opts || {}));
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (p[0] !== 'payment-receipts') return false;
  const role = String((u && u.role) || '');
  if (!READ.includes(role) && !CREATE.includes(role)) throw forbid('إيصالات الدفع للحسابات والإدارة والتشغيل');
  if (method === 'GET' && !p[1]) {
    const q = (k) => (url && url.searchParams.get(k)) || null;
    return send(res, 200, list({ client: q('client'), status: q('status'), method: q('method'), from: q('from'), to: q('to') })), true;
  }
  if (method === 'GET' && p[1]) { const v = view(decodeURIComponent(p[1])); if (!v) throw nf('الإيصال غير موجود'); return send(res, 200, v), true; }
  if (method === 'POST' && !p[1]) {
    if (!CREATE.includes(role)) throw forbid('إنشاء إيصال دفع للحسابات والإدارة والتشغيل');
    // الهيدر بأي حالة أحرف: Node بيسطّر أسماء الهيدرات، وبعض العملاء بتبعت Pascal-Case
    let hdr = '';
    try {
      const hs = (req && req.headers) || {};
      for (const k of Object.keys(hs)) { if (k.toLowerCase() === 'idempotency-key' || k.toLowerCase() === 'x-idempotency-key') { hdr = String(hs[k] || '').trim(); break; } }
    } catch (e) { hdr = ''; }
    return send(res, 200, create(await readBody(req), u, hdr || null)), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'approve') { if (!APPROVE.includes(role)) throw forbid('اعتماد إيصالات الدفع للمحاسب أو الإدارة فقط'); return send(res, 200, approve(decodeURIComponent(p[1]), await readBody(req), u)), true; }
  if (method === 'POST' && p[1] && p[2] === 'reject') { if (!APPROVE.includes(role)) throw forbid('رفض إيصالات الدفع للمحاسب أو الإدارة فقط'); return send(res, 200, reject(decodeURIComponent(p[1]), await readBody(req), u)), true; }
  if (method === 'POST' && p[1] && p[2] === 'void') { if (!VOID.includes(role)) throw forbid('إلغاء إيصال معتمد للمحاسب أو الإدارة فقط'); return send(res, 200, voidReceipt(decodeURIComponent(p[1]), await readBody(req), u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { ensure, nextNo, create, approve, reject, voidReceipt, view, list, text, route, METHODS, STATUSES, READ, CREATE, APPROVE, VOID };
