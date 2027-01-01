'use strict';
// refundrule.js — ٢٨ ديسمبر ٢٠٢٦ (UJ-DEP-30): قاعدة الاسترداد عند إلغاء النقلة.
//   بتقرا **المسجل على النقلة** بس (cancel_fee · cancel_fee_state · المدفوع) ومابتخترعش نسبة.
//   - cancel_fee_state = 'لا رسوم' أو cancel_fee = 0  ⇒ استرداد كامل
//   - 0 < cancel_fee < المدفوع                        ⇒ استرداد الرصيد (المدفوع − الرسوم)
//   - cancel_fee >= المدفوع                            ⇒ مفيش استرداد
//   الدالة **قراءة/حساب بس** — مش موصولة بأي مسار صرف لحد ما محمد يعتمد السياسة.
const D = require('./db');

// ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:١٤م): الغرامة اللي مش بتتحصّل تبقى **بند مستحق على كشف العميل بنوعه الخاص**
// («غرامة غير محصّلة») — **صفر قيد في الدفتر** لحد ما الكاش يدخل، و**صفر فاتورة بغرامة**.
// لما تتحصّل، إيصال دفع عادي هو اللي بيعمل القيد. الجدول ده سجل البند بس.
function ensurePenalties() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS client_penalties(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party_code TEXT NOT NULL,
    operation TEXT,
    amount REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'غير محصّلة',
    ref TEXT UNIQUE,
    at TEXT,
    created_by TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS client_penalties_party ON client_penalties(party_code, status);`);
}
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
// ٢٨ ديسمبر ٢٠٢٦: تصحيح عمودين — `deposit_receipts` عموده **operation** مش op_code،
// و`invoice_payments` مالوش op_code خالص (مربوط بالفاتورة). قبل التصحيح الاستعلام كان بيرمي،
// والخطأ متبلَّع ⇒ paid = ٠ دايمًا ⇒ أي استرداد بيطلع صفر. (قِيس: المدفوع ٢٠٬٠٠٠ كان بيرجع ٠.)
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
function paidOf(opCode) {
  const c = String(opCode || '');
  if (!c) return 0;
  let paid = 0;
  try { paid += Number(D.db.prepare("SELECT COALESCE(SUM(amount),0) a FROM deposit_receipts WHERE operation=? AND COALESCE(status,'')<>'ملغى' AND COALESCE(void_reason,'')=''").get(c).a) || 0; } catch (e) { }
  try {
    paid += Number(D.db.prepare("SELECT COALESCE(SUM(p.amount),0) a FROM invoice_payments p JOIN invoices i ON i.invoice_no=p.invoice_no WHERE i.op_code=? AND p.voided_at IS NULL").get(c).a) || 0;
  } catch (e) { }
  return r2(paid);
}
// DEF-062 (٣١ ديسمبر ٢٠٢٦): كان فيه تعريفين لـruleOf — ده القديم (قبل قاعدة «العربية اتحركت؟») وشاله،
// والتعريف اللي تحت هو النافذ (بيقرا movedOf ويحسب penalty_uncollected).
// ---- ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main ٦:٠٢م): «محتاج غرامة إلغاء لو العربية اتحركت فعلا والباقي تمام» ----
// الشرط الحاكم = هل العربية اتحركت فعلًا؟ المصدر **مقيس** ومطابق للي compute بيحسبه (compute.js:473):
//   أول حدث مرحلة غير ملغي (op_stage_events) · أو الحالة في مراحل التنفيذ · أو جلسة قيادة سجّلت حركة
//   (drv_sessions.moving_sec) · أو إثبات تسليم (pods). مفيش خانة يدوية.
const MOVED_STATUSES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
function movedOf(opCodeOrRow) {
  const row = (opCodeOrRow && typeof opCodeOrRow === 'object') ? opCodeOrRow : (D.getRow('operations', String(opCodeOrRow || '')) || {});
  const code = String(row.code || '');
  const st = String(row.status || '').trim();
  if (MOVED_STATUSES.includes(st)) return { moved: true, why: 'الحالة: ' + st };
  if (!code) return { moved: false, why: 'مفيش كود نقلة' };
  try {
    const ev = D.db.prepare('SELECT MIN(event_at) t FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0').get(code);
    if (ev && ev.t) return { moved: true, why: 'أول حدث مرحلة: ' + String(ev.t) };
  } catch (e) { }
  try {
    const dr = D.db.prepare('SELECT moving_sec FROM drv_sessions WHERE op=? ORDER BY id DESC LIMIT 1').get(code);
    if (dr && +dr.moving_sec > 0) return { moved: true, why: 'جلسة قيادة سجّلت حركة (' + Math.round(+dr.moving_sec / 60) + ' دقيقة)' };
  } catch (e) { }
  // REFUND-POD-MOVEMENT (٣١ ديسمبر ٢٠٢٦): كان بيسأل جدول `pods` **مش موجود في السكيما**، والاستعلام
  //   جوه catch فاضي ⇒ إشارة «فيه إثبات تسليم» عمرها ما اشتغلت. الأثر المقاس: نقلة بحالة «مؤكدة» عليها
  //   إثبات تسليم حقيقي ومدفوع ١٠٬٠٠٠ ورسوم إلغاء ٣٬٠٠٠ 'مستحقة' كانت بتحكم **استرداد كامل ١٠٬٠٠٠**
  //   بدل ٧٬٠٠٠ — يعني ٣٬٠٠٠ زيادة على العميل في كل إلغاء وراه تسليم مسجّل.
  //   الإثبات متسجل في attachments بنوع POD (نفس اللي compute.js:295 بيقراه) — فبنقرا من نفس المصدر.
  try {
    const _PODK = (() => { try { return require('./compute').POD_KIND; } catch (e) { return 'إثبات تسليم (POD)'; } })();
    const pd = D.db.prepare("SELECT COUNT(*) n FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get(code, _PODK);
    if (pd && +pd.n > 0) return { moved: true, why: 'إثبات تسليم مسجل' };
  } catch (e) { }
  return { moved: false, why: 'مفيش أي حركة مسجلة على النقلة' };
}

// القاعدة الكاملة: (١) متحركتش ⇒ استرداد كامل مهما كان الرقم (٢) الحالة «لا رسوم» حاكمة على الرقم
// (٣) اتحركت ⇒ الرسوم بتتخصم (٤) الاسترداد **مش سالب**: الغرامة ≥ المدفوع ⇒ استرداد صفر
//     والفرق يتسجل «غرامة غير محصّلة» (دَين على العميل، مش خصم تلقائي — قرار main ٦:٠٣م).
const NO_FEE_STATES = ['لا رسوم', 'غير مستحقة', 'معفى', 'بدون رسوم'];
function ruleOf(opCodeOrRow) {
  const row = (opCodeOrRow && typeof opCodeOrRow === 'object') ? opCodeOrRow : (D.getRow('operations', String(opCodeOrRow || '')) || {});
  const paid = (opCodeOrRow && typeof opCodeOrRow === 'object' && opCodeOrRow._paid != null) ? r2(opCodeOrRow._paid) : paidOf(row.code);
  const mv = (opCodeOrRow && typeof opCodeOrRow === 'object' && opCodeOrRow._moved != null) ? { moved: !!opCodeOrRow._moved, why: 'من النداء' } : movedOf(row);
  const fee0 = r2(row.cancel_fee);
  const state = String(row.cancel_fee_state || '').trim();
  const noFee = NO_FEE_STATES.includes(state) || fee0 <= 0.005;
  let mode = 'full', fee = 0, refund = paid, penalty_uncollected = 0;
  if (!mv.moved) { mode = 'full'; fee = 0; refund = paid; }            // متحركتش ⇒ لا رسوم
  else if (noFee) { mode = 'full'; fee = 0; refund = paid; }             // «لا رسوم» حاكمة
  else if (fee0 < paid - 0.005) { mode = 'balance'; fee = fee0; refund = r2(paid - fee0); }
  else { mode = 'none'; fee = fee0; refund = 0; penalty_uncollected = r2(Math.max(0, fee0 - paid)); }
  return { ok: true, operation: row.code || null, paid, cancel_fee: fee0, cancel_fee_state: state || null,
    moved: mv.moved, moved_why: mv.why, mode, refund, fee_kept: r2(paid - refund), penalty_uncollected };
}

// تنفيذ الاسترداد بعد اعتماد الإلغاء: بيكتب صف في client_credits (نفس مصدر الرصيد في النظام).
// حالة الصف: «رد مطلوب» لو العميل مالوش مستحقات (نقدي) · «رصيد» لو عليه فلوس (قرار main ٦:٠٢م).
// الحماية: لازم اعتماد صريح (approved) + مش نفس اللي سجّل رسوم الإلغاء (فصل مهام).
function applyRefund(opCode, u, opts) {
  const o = opts || {};
  const who = String((u && (u.username || u.name)) || '').trim();
  if (o.approved !== true) { const e = new Error('الاسترداد محتاج اعتماد صريح'); e.code = 'REFUND_NEEDS_APPROVAL'; throw e; }
  if (!who) { const e = new Error('مفيش معتمد'); e.code = 'REFUND_NO_APPROVER'; throw e; }
  const row = D.getRow('operations', String(opCode || '')) || {};
  if (!row.code) { const e = new Error('النقلة غير موجودة'); e.code = 'REFUND_NO_OP'; throw e; }
  // ٢٨ ديسمبر ٢٠٢٦: `operations` مالوش عمود `cancel_fee_by` — الفحص بيتخطى لحد ما يبقى فيه عمود
  // يسجل مين كتب الرسوم (مسجل عند main). العمود لو اتعمل، الفحص بيشتغل تلقائيًا.
  const rec = String(row.cancel_fee_by || '').trim();
  if (rec && rec === who) { const e = new Error('اللي سجّل رسوم الإلغاء مايعتمدش الاسترداد'); e.code = 'REFUND_FOUR_EYES'; throw e; }
  // ٢٨ ديسمبر ٢٠٢٦: `operations` مالوش عمود client — العميل من العرض (offers.client).
  const _of = (() => { try { return D.getRow('offers', String(row.offer || '')) || {}; } catch (e) { return {}; } })();
  const party = String(_of.client || row.client || '').trim();
  if (!party) { const e = new Error('النقلة مش مربوطة بعميل (عرض مفقود)'); e.code = 'REFUND_NO_PARTY'; throw e; }
  const r = ruleOf(row);
  // بند «غرامة غير محصّلة» على كشف العميل — بيتكتب هنا حتى لو الاسترداد صفر (قرار main ٦:١٤م)
  let penalty_ref = null;
  if (r.penalty_uncollected > 0) {
    ensurePenalties();
    penalty_ref = 'PENALTY-' + row.code;
    const _of2 = (() => { try { return D.getRow('offers', String(row.offer || '')) || {}; } catch (e) { return {}; } })();
    const _party = String(_of2.client || row.client || '').trim();
    if (_party && !D.db.prepare('SELECT 1 FROM client_penalties WHERE ref=?').get(penalty_ref)) {
      D.db.prepare('INSERT INTO client_penalties(party_code,operation,amount,currency,reason,status,ref,at,created_by,is_test) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(_party, row.code, r.penalty_uncollected, String(row.c_cur || 'جنيه'), 'غرامة إلغاء غير محصّلة — النقلة ' + row.code, 'غير محصّلة', penalty_ref, D.now(), who, 0);
      try { D.audit(who, 'penalty_uncollected', 'operations', row.code, { amount: r.penalty_uncollected, ref: penalty_ref }); } catch (e) { }
    }
  }
  if (!(r.refund > 0)) return Object.assign({}, r, { applied: false, penalty_ref, reason: r.penalty_uncollected > 0 ? 'غرامة غير محصّلة' : 'مفيش مبلغ يسترد' });
  // رصيد العميل من نفس مصدر النظام (compute) — لو مالوش مستحقات ⇒ نقدي، لو عليه ⇒ رصيد
  let balance = (o.party_balance != null) ? r2(o.party_balance) : null;   // override للاختبار/النداء من مسار عنده الرصيد
  if (balance == null) try { const C = require('./compute'); const A = C.computeAll(); const p = (A && A.R && A.R.parties || []).find((x) => String(x.code).toUpperCase() === String(party || '').toUpperCase()); if (p) balance = r2(p.balance); } catch (e) { balance = null; }
  const cash = balance == null ? true : !(balance > 0.005);
  const state = cash ? 'رد مطلوب' : 'رصيد';
  const ref = 'REFUND-' + row.code;
  try {
    const CR = require('./credits')(D); CR.ensure();
    if (D.db.prepare('SELECT 1 FROM client_credits WHERE ref=?').get(ref)) return Object.assign({}, r, { applied: false, reason: 'الاسترداد مسجل بالفعل', ref });
    const at = D.now();
    D.db.prepare('INSERT INTO client_credits(party_code,amount,cur,currency,remaining,refund_state,ref,source,source_ref,at,created_at,created_by,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(party, r.refund, 'EGP', 'جنيه', state === 'رصيد' ? r.refund : 0, state, ref, 'استرداد إلغاء النقلة ' + row.code, row.code, at, at, who, 'غرامة إلغاء ' + r.fee_kept + (r.penalty_uncollected > 0 ? ' — غير محصّلة ' + r.penalty_uncollected : ''));
  } catch (e) {
    if (e && e.code) throw e;
    const er = new Error('تعذر تسجيل الاسترداد: ' + (e && e.message)); er.code = 'REFUND_WRITE_FAILED'; throw er;
  }
  try { D.audit(who, 'refund_applied', 'operations', row.code, { refund: r.refund, fee_kept: r.fee_kept, penalty_uncollected: r.penalty_uncollected, state, moved_why: r.moved_why }); } catch (e) { }
  return Object.assign({}, r, { applied: true, ref, refund_state: state, party_balance: balance, cash, penalty_ref });
}
// ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:١٥م): البند بيتقفل «محصّلة» لما إيصال دفع يتحصّل — بربط **صريح** بالـref.
// التحصيل الجزئي ⇒ «محصّلة جزئيًا» بالباقي · مفيش إيصال يقفل بندين بنفس المبلغ (كل إيصال مربوط ببند واحد
// وكل بند بياخد إيصالاته بالمجموع) · القيد بيتعمل في مسار الإيصال نفسه، مش هنا.
function ensurePenaltyCols() {
  ensurePenalties();
  const have = new Set(D.db.prepare('PRAGMA table_info(client_penalties)').all().map((c) => c.name));
  for (const [n, ddl] of [['collected_amount', 'REAL DEFAULT 0'], ['collected_at', 'TEXT'], ['collected_by', 'TEXT']])
    if (!have.has(n)) D.db.exec('ALTER TABLE client_penalties ADD COLUMN ' + n + ' ' + ddl);
  D.db.exec('CREATE TABLE IF NOT EXISTS penalty_collections(id INTEGER PRIMARY KEY AUTOINCREMENT, penalty_ref TEXT, receipt_ref TEXT UNIQUE, amount REAL, at TEXT, by TEXT)');
}
function collectPenalty(penaltyRef, receiptRef, amount, u) {
  const ref = String(penaltyRef || '').trim();
  const rc = String(receiptRef || '').trim();
  const amt = r2(amount);
  if (!ref) { const e = new Error('ربط الغرامة بالإيصال لازم يكون بالـref — مفيش تقفيل بالاسم'); e.code = 'PENALTY_NO_REF'; throw e; }
  if (!rc) { const e = new Error('رقم الإيصال مطلوب'); e.code = 'PENALTY_NO_RECEIPT'; throw e; }
  if (!(amt > 0)) { const e = new Error('مبلغ التحصيل يجب أن يكون أكبر من صفر'); e.code = 'PENALTY_BAD_AMOUNT'; throw e; }
  ensurePenaltyCols();
  const row = D.db.prepare('SELECT * FROM client_penalties WHERE ref=?').get(ref);
  if (!row) { const e = new Error('بند الغرامة غير موجود: ' + ref); e.code = 'PENALTY_NOT_FOUND'; throw e; }
  if (D.db.prepare('SELECT 1 FROM penalty_collections WHERE receipt_ref=?').get(rc)) {
    return { ok: true, already: true, ref, receipt: rc, status: row.status };   // نفس الإيصال مابيتحسبش مرتين
  }
  const total = r2(N(row.amount));
  const got = r2(N(row.collected_amount) + amt);
  if (got > total + 0.005) { const e = new Error('التحصيل (' + amt + ') أكبر من الباقي على البند (' + r2(total - N(row.collected_amount)) + ')'); e.code = 'PENALTY_OVER'; throw e; }
  const status = got >= total - 0.005 ? 'محصّلة' : 'محصّلة جزئيًا';
  D.db.prepare('INSERT INTO penalty_collections(penalty_ref,receipt_ref,amount,at,by) VALUES(?,?,?,?,?)').run(ref, rc, amt, D.now(), String((u && (u.username || u.name)) || 'system'));
  D.db.prepare('UPDATE client_penalties SET collected_amount=?, status=?, collected_at=?, collected_by=? WHERE ref=?').run(got, status, D.now(), String((u && (u.username || u.name)) || 'system'), ref);
  try { D.audit(String((u && u.username) || 'system'), 'penalty_collected', 'client_penalties', ref, { receipt: rc, amount: amt, collected: got, total, status }); } catch (e) { }
  return { ok: true, ref, receipt: rc, collected: got, remaining: r2(total - got), status };
}
module.exports = { ruleOf, paidOf, movedOf, applyRefund, ensurePenalties, ensurePenaltyCols, collectPenalty };
