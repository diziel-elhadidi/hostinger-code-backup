'use strict';
// ============================================================================
// clientwallet.js — محفظة العميل (بنود CLIENT-WALLET · CLIENT-WALLET-CORE ·
//                   CLIENT-WALLET-TOPUP · CLIENT-WALLET-PAY-TRIP · CLIENT-WALLET-REFUND)
//
// قاعدة المال الواحدة: رصيد العميل من `client_credits` بس (invoices.creditOf) — المحفظة
// **مش** مصدر رصيد جديد. هي الشاشة والحركة والطلبات فوق نفس الرصيد اللي الفواتير بتستخدمه.
//   شحن   : العميل يطلب → الحسابات تأكد إن الفلوس وصلت → invoices.addCredit (رصيد دائن)
//   دفع   : من الرصيد على فاتورة/نقلة — المبلغ بيتحسب على السيرفر (المتبقي)، مش من العميل
//   استرجاع: طلب → اعتماد مالي → خصم من الرصيد بنفس ترتيب الصرف (FIFO) وتسجيل الحركة
//
// ممنوع في الموديول ده: أي قاعدة مالية من عندنا (حد سحب، رسوم، نسبة). الحد الوحيد المطبَّق
// هو اللي موجود أصلًا في invoices.js (CREDIT_REFUND_MIN) — وأي قاعدة جديدة تيجي من محمد.
// ديزل مش بتموّل عميل: الرصيد ده فلوس العميل عندنا؛ الائتمان (credit_limit) صفر افتراضيًا.
// ============================================================================
const D = require('./db');

const CUR = 'جنيه';
// قواعد المحفظة في مكان واحد: walletrules.js (قرار محمد ٢٩ ديسمبر ٢٠٢٦ — إنستاباي/تحويل/كاش، مفيش فيزا).
const RULES = require('./walletrules');
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);

function fail(status, msg, code) { const e = new Error(msg); e.status = status; if (code) e.code = code; return e; }

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`
CREATE TABLE IF NOT EXISTS wallet_topups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'جنيه',
  amount REAL NOT NULL,
  method TEXT NOT NULL,
  ref_no TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'بانتظار التأكيد',
  idem TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT,
  decided_at TEXT,
  decided_by TEXT,
  decision_note TEXT,
  credit_id INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_topups_idem ON wallet_topups(party_code, idem) WHERE idem IS NOT NULL;
CREATE INDEX IF NOT EXISTS wallet_topups_party ON wallet_topups(party_code, status);

CREATE TABLE IF NOT EXISTS wallet_refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'جنيه',
  amount REAL NOT NULL,
  channel TEXT,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'بانتظار الاعتماد',
  idem TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT,
  decided_at TEXT,
  decided_by TEXT,
  decision_note TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_refunds_idem ON wallet_refunds(party_code, idem) WHERE idem IS NOT NULL;
CREATE INDEX IF NOT EXISTS wallet_refunds_party ON wallet_refunds(party_code, status);

-- حركة المحفظة: سجل واحد لكل تغيير، مربوط بمفتاح تكرار عشان أي إعادة إرسال ما تخصمش مرتين.
CREATE TABLE IF NOT EXISTS wallet_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'جنيه',
  kind TEXT NOT NULL,
  amount REAL NOT NULL,
  direction TEXT NOT NULL,
  ref TEXT,
  idem TEXT,
  status TEXT NOT NULL DEFAULT 'منفذة',
  invoice_no TEXT,
  op_code TEXT,
  topup_id INTEGER,
  refund_id INTEGER,
  note TEXT,
  at TEXT NOT NULL,
  by TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_moves_idem ON wallet_moves(party_code, idem) WHERE idem IS NOT NULL;
CREATE INDEX IF NOT EXISTS wallet_moves_party ON wallet_moves(party_code, at);
`);
  try { const cols = D.db.prepare('PRAGMA table_info(wallet_refunds)').all().map((c) => c.name); if (!cols.includes('channel')) D.db.exec('ALTER TABLE wallet_refunds ADD COLUMN channel TEXT'); } catch (e) { require('./procsafe').note('swallowed_ddl', e, { where: 'clientwallet.ensure.wallet_refunds' }); }
  // CANCEL-REVERSES-WALLET (١ يناير ٢٠٢٧، أمر main): الحركة الأصلية بتتعلّم معكوسة + إشارة لحركة العكس.
  //   العكس مش void — «دفع ثم استرجع» أوضح من «مفيش حركة» لو حصل خلاف مع العميل.
  try { const wc = D.db.prepare('PRAGMA table_info(wallet_moves)').all().map((c) => c.name);
    if (!wc.includes('reversed')) D.db.exec('ALTER TABLE wallet_moves ADD COLUMN reversed INTEGER DEFAULT 0');
    if (!wc.includes('reversed_by')) D.db.exec('ALTER TABLE wallet_moves ADD COLUMN reversed_by INTEGER');
    if (!wc.includes('reversed_at')) D.db.exec('ALTER TABLE wallet_moves ADD COLUMN reversed_at TEXT');
    if (!wc.includes('reverse_reason')) D.db.exec('ALTER TABLE wallet_moves ADD COLUMN reverse_reason TEXT');
  } catch (e) { require('./procsafe').note('swallowed_ddl', e, { where: 'clientwallet.ensure.reverse_cols' }); }
  _ready = true;
}

function INV() { return require('./invoices'); }

// ---------- القراءة ----------
function balance(party) {
  ensure();
  const code = S(party, 40);
  const available = r2(INV().creditOf(code, CUR));
  const pendingTopups = D.db.prepare("SELECT COALESCE(SUM(amount),0) s, COUNT(*) c FROM wallet_topups WHERE party_code=? AND currency=? AND status='بانتظار التأكيد'").get(code, CUR);
  const pendingRefunds = D.db.prepare("SELECT COALESCE(SUM(amount),0) s, COUNT(*) c FROM wallet_refunds WHERE party_code=? AND currency=? AND status='بانتظار الاعتماد'").get(code, CUR);
  // الائتمان معلومة بس: حد الطرف لو الأدمن حده لشركة موثوقة. مش بيدخل في المتاح — ديزل مش بتموّل.
  let limit = 0;
  try { const pr = D.db.prepare('SELECT credit_limit FROM parties WHERE code=?').get(code); limit = r2(pr && pr.credit_limit); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'clientwallet.balance.credit_limit' }); limit = 0; }
  return {
    currency: CUR,
    available,
    // اللي في الطريق مش رصيد: بيتعرض للمعلومة بس ومش بيدخل في المتاح
    pending_topup: r2(pendingTopups.s), pending_topup_count: Number(pendingTopups.c) || 0,
    pending_refund: r2(pendingRefunds.s), pending_refund_count: Number(pendingRefunds.c) || 0,
    credit_limit: limit,   // معلومة بس — الرصيد المتاح فوق مايشملهوش
    can_pay: available > 0,
  };
}

function moves(party, limit) {
  ensure();
  const rows = D.db.prepare('SELECT id,kind,amount,direction,status,invoice_no,op_code,note,at,by,ref FROM wallet_moves WHERE party_code=? ORDER BY id DESC LIMIT ?')
    .all(S(party, 40), Math.min(Number(limit) || 50, 200));
  return rows.map((m) => ({
    id: m.id, kind: m.kind, direction: m.direction, amount: r2(m.amount), status: m.status,
    invoice_no: m.invoice_no || null, op_code: m.op_code || null, note: m.note || null, at: m.at, by: m.by || null, ref: m.ref || null,
  }));
}

function view(party) {
  ensure();
  const b = balance(party);
  const topups = D.db.prepare('SELECT id,amount,method,ref_no,status,created_at,decided_at,decision_note FROM wallet_topups WHERE party_code=? ORDER BY id DESC LIMIT 20').all(S(party, 40));
  const refunds = D.db.prepare('SELECT id,amount,reason,status,created_at,decided_at,decision_note FROM wallet_refunds WHERE party_code=? ORDER BY id DESC LIMIT 20').all(S(party, 40));
  return Object.assign({ available: true, methods: RULES.methods() }, b, { moves: moves(party), topups, refunds });
}

// علامة المحفظة في رد الرئيسية
function tab(party) {
  try { const b = balance(party); return { available: true, balance: b.available, pending_topup: b.pending_topup, currency: b.currency }; }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'clientwallet.tab' }); return { available: false, balance: null, pending_topup: null, currency: CUR }; }
}

// ---------- الشحن ----------
function topupCreate(u, party, b) {
  ensure();
  const code = S(party, 40);
  const amount = r2(b && b.amount);
  if (!(amount > 0)) throw fail(400, 'اكتب مبلغ الشحن — لازم يكون أكبر من صفر.');
  const method = S(b && b.method, 40);
  if (!RULES.isMethod(method)) throw fail(400, 'اختر طريقة شحن من القايمة: ' + RULES.methods().join(' · '));
  const refNo = S(b && (b.ref_no || b.ref), 60);
  if (method !== 'كاش' && !refNo) throw fail(400, 'رقم العملية أو مرجع التحويل مطلوب مع ' + method + ' — عشان الحسابات تلاقي الفلوس.');
  const idem = S(b && b.idem, 80) || null;
  if (idem) { const ex = D.db.prepare('SELECT * FROM wallet_topups WHERE party_code=? AND idem=?').get(code, idem); if (ex) return { ok: true, topup: ex, duplicate: true }; }
  const at = D.now();
  const r = D.db.prepare('INSERT INTO wallet_topups(party_code,currency,amount,method,ref_no,note,status,idem,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(code, CUR, amount, method, refNo || null, S(b && b.note, 300) || null, 'بانتظار التأكيد', idem, at, S(u && u.username, 60));
  const id = Number(r.lastInsertRowid);
  try { D.audit(S(u && u.username, 60), 'wallet_topup_request', 'wallet_topups', String(id), { amount, method, ref_no: refNo || null }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_topup_request' }); }
  try {
    const NT = require('./notify'); const ids = NT.staff(['admin', 'acc_mgr', 'fin_mgr']);
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب شحن محفظة', title_en: 'Wallet top-up request', body: 'العميل ' + code + ' طلب شحن محفظة ' + amount + ' ' + CUR + ' (' + method + '). راجعه واعتمده بعد وصول الفلوس.', body_en: 'Client ' + code + ' requested a wallet top-up of ' + amount + ' EGP.', url: '/staff/#/wallet', tag: 'wtopup-' + id, type: 'money' }));
  } catch (e) { require('./procsafe').note('swallowed_notify:wtopup', e, { where: 'clientwallet.topupCreate' }); }
  const row = D.db.prepare('SELECT * FROM wallet_topups WHERE id=?').get(id);
  return { ok: true, topup: row };
}

function topupCancel(u, party, id) {
  ensure();
  const row = D.db.prepare('SELECT * FROM wallet_topups WHERE id=?').get(Number(id));
  if (!row || String(row.party_code) !== S(party, 40)) throw fail(404, 'طلب الشحن غير موجود على حسابك.');
  if (row.status !== 'بانتظار التأكيد') throw fail(400, 'الطلب اتقرر (' + row.status + ') — مش بينفع يتلغي.');
  D.db.prepare("UPDATE wallet_topups SET status='ملغي', decided_at=?, decided_by=?, decision_note=? WHERE id=?").run(D.now(), S(u && u.username, 60), 'إلغاء العميل', row.id);
  try { D.audit(S(u && u.username, 60), 'wallet_topup_cancel', 'wallet_topups', String(row.id), { amount: row.amount }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_topup_cancel' }); }
  return { ok: true, status: 'ملغي' };
}

// تأكيد الشحن — الحسابات بس. الفلوس ما تبقاش قابلة للاستخدام قبل الخطوة دي.
function topupDecide(u, id, accept, note) {
  ensure();
  const row = D.db.prepare('SELECT * FROM wallet_topups WHERE id=?').get(Number(id));
  if (!row) throw fail(404, 'طلب الشحن غير موجود.');
  if (row.status !== 'بانتظار التأكيد') throw fail(400, 'الطلب اتقرر قبل كده (' + row.status + ').');
  const at = D.now(), by = S(u && u.username, 60);
  if (!accept) {
    D.db.prepare("UPDATE wallet_topups SET status='مرفوض', decided_at=?, decided_by=?, decision_note=? WHERE id=?").run(at, by, S(note, 300) || null, row.id);
    try { D.audit(by, 'wallet_topup_reject', 'wallet_topups', String(row.id), { amount: row.amount }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_topup_reject' }); }
    return { ok: true, status: 'مرفوض' };
  }
  // شحن المحفظة رصيد قابل للاستخدام دايمًا: حد الـ٥٠٠٠ «رد مطلوب» مش حد للمحفظة (قرار محمد ٢٩/١٢).
  const credit = INV().addCredit({ party: row.party_code, cur: row.currency || CUR, amount: r2(row.amount), source: 'شحن محفظة', ref: 'WALLET-TOPUP-' + row.id, user: u, note: S(note, 200) || ('شحن محفظة #' + row.id), spendable: !RULES.creditRefundMinApplies() });
  if (!credit) throw fail(400, 'الرصيد ما اتضافش — راجع المبلغ.');
  D.db.prepare("UPDATE wallet_topups SET status='مؤكد', decided_at=?, decided_by=?, decision_note=?, credit_id=? WHERE id=?").run(at, by, S(note, 300) || null, credit.id, row.id);
  D.db.prepare('INSERT INTO wallet_moves(party_code,currency,kind,amount,direction,ref,idem,status,topup_id,note,at,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(row.party_code, row.currency || CUR, 'شحن محفظة', r2(row.amount), 'in', 'WALLET-TOPUP-' + row.id, 'topup-' + row.id, 'منفذة', row.id, S(note, 200) || null, at, by);
  try { D.audit(by, 'wallet_topup_confirm', 'wallet_topups', String(row.id), { amount: r2(row.amount), credit_id: credit.id, state: credit.state }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_topup_confirm' }); }
  return { ok: true, status: 'مؤكد', credit_state: credit.state, available_after: balance(row.party_code).available };
}

// ---------- الدفع من الرصيد ----------
function invoiceFor(party, b) {
  const no = S(b && (b.invoice_no || b.invoice), 60);
  if (no) {
    const inv = D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(no);
    if (!inv) throw fail(404, 'الفاتورة غير موجودة.');
    if (String(inv.party_code || '') !== S(party, 40)) throw fail(403, 'الفاتورة مش على حسابك.');
    if (String(inv.status || '') === 'ملغاة') throw fail(400, 'الفاتورة ملغاة.');
    return inv;
  }
  const op = S(b && (b.op_code || b.operation), 60);
  if (op) {
    const inv = D.db.prepare("SELECT * FROM invoices WHERE op_code=? AND party_code=? AND COALESCE(status,'')<>'ملغاة' ORDER BY id DESC LIMIT 1").get(op, S(party, 40));
    if (!inv) throw fail(404, 'مفيش فاتورة صادرة على النقلة دي — الفلوس بتتدفع على فاتورة، كلّم الحسابات.');
    return inv;
  }
  throw fail(400, 'حدد الفاتورة أو النقلة اللي عايز تدفعها.');
}

function payTrip(u, party, b) {
  ensure();
  const code = S(party, 40);
  const idem = S(b && b.idem, 80);
  if (!idem) throw fail(400, 'مفتاح التكرار (idem) مطلوب — عشان ضغطة مرتين ما تدفعش مرتين.');
  const dup = D.db.prepare('SELECT * FROM wallet_moves WHERE party_code=? AND idem=?').get(code, idem);
  if (dup) return { ok: true, duplicate: true, move: dup, available_after: balance(code).available };
  const inv = invoiceFor(code, b);
  const out = r2(INV().outstandingOf(inv));
  if (!(out > 0)) throw fail(400, 'الفاتورة مسددة بالكامل — مفيش متبقي.');
  const avail = r2(INV().creditOf(code, inv.currency || CUR));
  if (!(avail > 0)) throw fail(400, 'رصيد المحفظة صفر — اشحن الأول.', 'WALLET_EMPTY');
  const want = b && b.amount != null ? r2(b.amount) : out;
  if (!(want > 0)) throw fail(400, 'المبلغ لازم يكون أكبر من صفر.');
  if (want > out + 0.01) throw fail(400, 'المبلغ أكبر من المتبقي على الفاتورة (' + out + ' ' + (inv.currency || CUR) + ').');
  if (want > avail + 0.01) throw fail(400, 'المتاح في المحفظة ' + avail + ' ' + (inv.currency || CUR) + ' — أقل من ' + want + '.');
  const used = r2(INV().useCredit(code, inv.currency || CUR, want, inv.invoice_no, u));
  if (!(used > 0)) throw fail(400, 'الخصم من الرصيد ما تمّش — راجع الحسابات.');
  const at = D.now();
  D.db.prepare('INSERT INTO wallet_moves(party_code,currency,kind,amount,direction,ref,idem,status,invoice_no,op_code,note,at,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, inv.currency || CUR, 'دفع من المحفظة', used, 'out', 'INV-' + inv.invoice_no, idem, 'منفذة', inv.invoice_no, inv.op_code || null, S(b && b.note, 200) || null, at, S(u && u.username, 60));
  try { D.audit(S(u && u.username, 60), 'wallet_pay_trip', 'invoices', String(inv.invoice_no), { amount: used, op_code: inv.op_code || null, idem }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_pay_trip' }); }
  return { ok: true, paid: used, invoice_no: inv.invoice_no, remaining_on_invoice: r2(INV().outstandingOf(inv)), available_after: balance(code).available };
}

// ---------- عكس دفع من المحفظة ----------
// CANCEL-REVERSES-WALLET (١ يناير ٢٠٢٧، أمر main): العميل دفع من محفظته والنقلة اتلغت والفلوس فضلت منفذة.
//   العكس: حركة معاكسة (in) بنفس المبلغ + الأصل يتعلّم reversed + الرصيد يرجع بالظبط.
//   مش void على الأصل — الاتنين يفضلوا في التدقيق والمسار مقروء.
function reverseMove(u, party, moveId, b) {
  ensure();
  const code = S(party, 40);
  const why = String((b && (b.reason || b.note)) || '').trim().slice(0, 300);
  const m = D.db.prepare('SELECT * FROM wallet_moves WHERE id=?').get(Number(moveId));
  if (!m || String(m.party_code) !== code) throw fail(404, 'الحركة غير موجودة على حسابك.');
  if (String(m.direction) !== 'out') throw fail(400, 'العكس للحركات الخارجة بس (دفع من المحفظة).');
  if (String(m.reversed || 0) === '1') throw fail(400, 'الحركة معكوسة بالفعل — حركة العكس رقم ' + m.reversed_by + '.');
  if (why.length < 5) throw fail(400, 'اكتب سبب الاسترجاع (٥ حروف على الأقل)');
  const cur = String(m.currency || CUR), amount = r2(m.amount), by = S(u && u.username, 60) || 'system';
  let compId = null, credit = null;
  D.tx(() => {
    compId = Number(D.db.prepare('INSERT INTO wallet_moves(party_code,currency,kind,amount,direction,ref,idem,status,invoice_no,op_code,note,at,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, cur, 'استرجاع دفع', amount, 'in', 'REV:' + m.id, 'rev-' + m.id, 'منفذة', m.invoice_no || null, m.op_code || null, why, D.now(), by).lastInsertRowid);
    D.db.prepare('UPDATE wallet_moves SET reversed=1, reversed_by=?, reversed_at=?, reverse_reason=? WHERE id=? AND COALESCE(reversed,0)=0')
      .run(compId, D.now(), why, m.id);
    // الرصيد يرجع للفاتورة/المحفظة بنفس المبلغ — قابل للاستخدام
    credit = INV().addCredit({ party: code, cur, amount, source: 'استرجاع دفع محفظة', ref: 'REV-' + m.id, user: u, spendable: true, note: why });
    require('./procsafe').note('wallet_reverse', new Error('عكس دفع محفظة'), { where: 'clientwallet.reverseMove', move: m.id, comp: compId, amount });
  });
  try { D.audit(by, 'wallet_reverse', 'wallet_moves', String(m.id), { reverse_move: compId, amount, currency: cur, reason: why, invoice_no: m.invoice_no || null }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.reverseMove' }); }
  return { ok: true, reversed_move: m.id, reverse_move: compId, amount, currency: cur, credit_id: credit && credit.id, available_after: balance(code).available };
}

// عكس كل مدفوعات المحفظة على نقلة اتلغت — المسار اللي بيتنادى من الإلغاء
function reverseForOperation(u, opCode, reason) {
  ensure();
  const op = String(opCode || '');
  if (!op) return { ok: true, reversed: [] };
  const rows = D.db.prepare("SELECT * FROM wallet_moves WHERE op_code=? AND direction='out' AND COALESCE(reversed,0)=0").all(op);
  const out = [];
  for (const m of rows) { try { out.push(reverseMove(u, m.party_code, m.id, { reason: reason || ('إلغاء النقلة ' + op) })); } catch (e) { out.push({ error: e.message, move: m.id }); } }
  return { ok: true, reversed: out };
}

// ---------- الاسترجاع ----------
function refundCreate(u, party, b) {
  ensure();
  const code = S(party, 40);
  const amount = r2(b && b.amount);
  if (!(amount > 0)) throw fail(400, 'اكتب مبلغ الاسترجاع — لازم يكون أكبر من صفر.');
  const avail = r2(INV().creditOf(code, CUR));
  if (amount > avail + 0.01) throw fail(400, 'المتاح للاسترجاع ' + avail + ' ' + CUR + ' — أقل من ' + amount + '.');
  const idem = S(b && b.idem, 80) || null;
  if (idem) { const ex = D.db.prepare('SELECT * FROM wallet_refunds WHERE party_code=? AND idem=?').get(code, idem); if (ex) return { ok: true, refund: ex, duplicate: true }; }
  // نفس القناة (قرار محمد): لو العميل حدد قناة لازم تكون من قنوات الشحن المعتمدة،
  // والاعتماد بيتأكد إن الرصيد اللي بيتخصم دخل فعلًا من نفس القناة.
  const channel = S(b && b.channel, 40) || null;
  if (channel && !RULES.isMethod(channel)) throw fail(400, 'قناة الاسترجاع لازم تكون من قنوات الشحن: ' + RULES.methods().join(' · '));
  const at = D.now();
  const r = D.db.prepare('INSERT INTO wallet_refunds(party_code,currency,amount,channel,reason,status,idem,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(code, CUR, amount, channel, S(b && b.reason, 300) || null, 'بانتظار الاعتماد', idem, at, S(u && u.username, 60));
  const id = Number(r.lastInsertRowid);
  try { D.audit(S(u && u.username, 60), 'wallet_refund_request', 'wallet_refunds', String(id), { amount }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_refund_request' }); }
  try {
    const NT = require('./notify'); const ids = NT.staff(['admin', 'acc_mgr', 'fin_mgr']);
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب استرجاع من محفظة', title_en: 'Wallet refund request', body: 'العميل ' + code + ' طلب استرجاع ' + amount + ' ' + CUR + ' من محفظته.', body_en: 'Client ' + code + ' requested a ' + amount + ' EGP wallet refund.', url: '/staff/#/wallet', tag: 'wrefund-' + id, type: 'money' }));
  } catch (e) { require('./procsafe').note('swallowed_notify:wrefund', e, { where: 'clientwallet.refundCreate' }); }
  return { ok: true, refund: D.db.prepare('SELECT * FROM wallet_refunds WHERE id=?').get(id) };
}

function refundDecide(u, id, accept, note) {
  ensure();
  const row = D.db.prepare('SELECT * FROM wallet_refunds WHERE id=?').get(Number(id));
  if (!row) throw fail(404, 'طلب الاسترجاع غير موجود.');
  if (row.status !== 'بانتظار الاعتماد') throw fail(400, 'الطلب اتقرر قبل كده (' + row.status + ').');
  const at = D.now(), by = S(u && u.username, 60);
  if (!accept) {
    D.db.prepare("UPDATE wallet_refunds SET status='مرفوض', decided_at=?, decided_by=?, decision_note=? WHERE id=?").run(at, by, S(note, 300) || null, row.id);
    try { D.audit(by, 'wallet_refund_reject', 'wallet_refunds', String(row.id), { amount: row.amount }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_refund_reject' }); }
    return { ok: true, status: 'مرفوض' };
  }
  // الخصم بنفس ترتيب الصرف: الأقدم الأول، ومن صفوف «رصيد» المتاحة بس.
  // الفحص قبل أي خصم: طلب أكبر من المتاح مايخصمش جزء ويسيب الباقي معلّق.
  const avail = r2(INV().creditOf(String(row.party_code), row.currency || CUR));
  if (r2(row.amount) > avail + 0.01) throw fail(400, 'المتاح ' + avail + ' ' + (row.currency || CUR) + ' — أقل من المبلغ المطلوب. الطلب ما اتنفذش.');
  // نفس القناة: كل صفوف الرصيد اللي هتتخصم لازم تكون داخلة من نفس قناة الشحن،
  // ولو العميل حدد قناة في الطلب لازم تطابق. (قرار محمد ٢٩/١٢: «يرجع على نفس القناة اللي دخل منها».)
  const creditRows = D.db.prepare("SELECT * FROM client_credits WHERE party_code=? AND currency=? AND remaining>0 AND COALESCE(refund_state,'رصيد')='رصيد' ORDER BY id").all(String(row.party_code), row.currency || CUR);
  const channelOf = (srcRef) => {
    const m = /^WALLET-TOPUP-(\d+)$/.exec(String(srcRef || ''));
    if (!m) return null;
    const t = D.db.prepare('SELECT method FROM wallet_topups WHERE id=?').get(Number(m[1]));
    return t ? String(t.method) : null;
  };
  let pickLeft = r2(row.amount);
  const chanSet = new Set();
  for (const c of creditRows) {
    if (pickLeft <= 0) break;
    const take = Math.min(r2(c.remaining), pickLeft);
    if (!(take > 0)) continue;
    const ch = channelOf(c.source_ref);
    if (ch) chanSet.add(ch);
    pickLeft = r2(pickLeft - take);
  }
  if (RULES.refundSameChannel() && chanSet.size > 1) throw fail(400, 'الرصيد المطلوب استرجاعه دخل من أكتر من قناة (' + Array.from(chanSet).join(' · ') + ') — قسّم الطلب لكل قناة لوحدها.');
  const chan = row.channel || (chanSet.size === 1 ? Array.from(chanSet)[0] : null);
  if (RULES.refundSameChannel() && chanSet.size === 1 && row.channel && String(row.channel) !== Array.from(chanSet)[0]) throw fail(400, 'الاسترجاع بيرجع على نفس القناة اللي دخل منها (' + Array.from(chanSet)[0] + ') — الطلب مكتوب على ' + row.channel + '.');
  let left = r2(row.amount);
  const rows = creditRows;
  for (const c of rows) {
    if (left <= 0) break;
    const take = Math.min(r2(c.remaining), left);
    if (!(take > 0)) continue;
    const rest = r2(c.remaining - take);
    D.db.prepare('UPDATE client_credits SET remaining=? WHERE id=?').run(rest, c.id);
    left = r2(left - take);
  }
  if (left > 0.01) throw fail(400, 'الرصيد المتاح أقل من المبلغ المطلوب — الطلب ما اتنفذش.');
  D.db.prepare("UPDATE wallet_refunds SET status='تم الاسترجاع', decided_at=?, decided_by=?, decision_note=?, channel=COALESCE(channel,?) WHERE id=?").run(at, by, S(note, 300) || null, chan, row.id);
  D.db.prepare('INSERT INTO wallet_moves(party_code,currency,kind,amount,direction,ref,idem,status,refund_id,note,at,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(row.party_code, row.currency || CUR, 'استرجاع من المحفظة', r2(row.amount), 'out', 'WALLET-REFUND-' + row.id, 'refund-' + row.id, 'منفذة', row.id, S(note, 200) || null, at, by);
  try { D.audit(by, 'wallet_refund_approve', 'wallet_refunds', String(row.id), { amount: r2(row.amount), channel: chan }); } catch (e) { require('./procsafe').note('swallowed_audit', e, { where: 'clientwallet.wallet_refund_approve' }); }
  return { ok: true, status: 'تم الاسترجاع', channel: chan, available_after: balance(row.party_code).available };
}

// ---------- قوايم الحسابات ----------
function pending() {
  ensure();
  return {
    topups: D.db.prepare("SELECT * FROM wallet_topups WHERE status='بانتظار التأكيد' ORDER BY id LIMIT 200").all(),
    refunds: D.db.prepare("SELECT * FROM wallet_refunds WHERE status='بانتظار الاعتماد' ORDER BY id LIMIT 200").all(),
  };
}

// ---------- الراوتس ----------
// portal: /api/portal/wallet[/topup|/topup/:id/cancel|/pay-trip|/refund]
// حسابات: /api/fin/wallet[/pending|/topup/:id/confirm|/topup/:id/reject|/refund/:id/approve|/refund/:id/reject]
// أدوار كل قرار من walletrules (اعتماد الشحن ≠ اعتماد الاسترجاع).
const canConfirm = (u) => RULES.confirmRoles().includes(String((u && u.role) || ''));
const canRefund = (u) => RULES.refundRoles().includes(String((u && u.role) || ''));
const FIN_ROLES = RULES.confirmRoles().concat(RULES.refundRoles()).filter((v, i, a) => a.indexOf(v) === i);
function serve(p, method, ctx) {
  const { u, b, res, send, bad, nf, forbid } = ctx;
  const ctxOf = ctx.context;
  const me = () => { const x = ctxOf ? ctxOf(u) : null; if (!x || !x.p || !x.p.code) throw fail(409, 'حسابك مش مربوط بطرف بعد — الإدارة هي اللي بتربطه.', 'NO_PARTY'); return x; };

  if (p[0] === 'portal' && p[1] === 'wallet') {
    const x = me();
    if (String(x.kind || '') !== 'client') throw forbid('محفظة الفلوس لحساب العميل بس.');
    if (p[2] === undefined || p[2] === '') {
      if (method !== 'GET') throw bad('استخدم GET لقراءة المحفظة.');
      return send(res, 200, view(x.p.code)), true;
    }
    if (p[2] === 'topup' && p[3] === undefined) {
      if (method !== 'POST') throw bad('استخدم POST لطلب الشحن.');
      return send(res, 200, topupCreate(u, x.p.code, b || {})), true;
    }
    if (p[2] === 'topup' && p[3] && p[4] === 'cancel') {
      if (method !== 'POST') throw bad('استخدم POST لإلغاء الطلب.');
      return send(res, 200, topupCancel(u, x.p.code, p[3])), true;
    }
    if (p[2] === 'pay-trip' && p[3] === undefined) {
      if (method !== 'POST') throw bad('استخدم POST للدفع من المحفظة.');
      return send(res, 200, payTrip(u, x.p.code, b || {})), true;
    }
    if (p[2] === 'refund' && p[3] === undefined) {
      if (method !== 'POST') throw bad('استخدم POST لطلب الاسترجاع.');
      return send(res, 200, refundCreate(u, x.p.code, b || {})), true;
    }
    return false;
  }

  if (p[0] === 'fin' && p[1] === 'wallet') {
    const role = String((u && u.role) || '');
    if (!FIN_ROLES.includes(role)) throw forbid('شاشة محافظ العملاء للحسابات والإدارة فقط.');
    if ((p[2] === undefined || p[2] === '') && method === 'GET') return send(res, 200, pending()), true;
    if (p[2] === 'pending' && method === 'GET') return send(res, 200, pending()), true;
    if (p[2] === 'topup' && p[3] && (p[4] === 'confirm' || p[4] === 'reject') && method === 'POST') {
      if (!canConfirm(u)) throw forbid('اعتماد وصول فلوس الشحن للحسابات والإدارة بس.');
      const accept = p[4] === 'confirm';
      return send(res, 200, topupDecide(u, p[3], accept, b && (b.note || b.reason))), true;
    }
    if (p[2] === 'refund' && p[3] && (p[4] === 'approve' || p[4] === 'reject') && method === 'POST') {
      if (!canRefund(u)) throw forbid('اعتماد الاسترجاع لمحمد أو الأدمن بس.');
      const accept = p[4] === 'approve';
      return send(res, 200, refundDecide(u, p[3], accept, b && (b.note || b.reason))), true;
    }
    return false;
  }
  return false;
}

module.exports = { CUR, RULES, ensure, balance, view, moves, tab, topupCreate, topupCancel, topupDecide, payTrip, refundCreate, refundDecide, pending, serve , reverseMove, reverseForOperation };
