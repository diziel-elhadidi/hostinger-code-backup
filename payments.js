'use strict';
// دفعات البوليصة وقنوات الدفع — موديول مستقل. غير مربوط بـserver.js (كود ميت حتى التوصيل بعد الباكدج).
// المصادر: 56484313 · 56492201/56495634 · 56496611 · 56499942 + 56503915
// PAYMENTS-REMAINING-NEGATIVE (٣٠/١٢/٢٠٢٦): دالة واحدة لمستحق النقلة — بتشتغل على الصف المحسوب وعلى الصف الخام.
//   الخطأ في ٦٣٥: clientTotalDue اتنادت على الصف الخام (مفيهوش client_price ولا cinv) فرجّعت ٠،
//   والمتبقي بقى ٠ − ٢١٬٥٠٠ = −٢١٬٥٠٠ فكل دفعة اتّرفت. القاعدة: cinv لو موجود، وإلا client_price + الإداري، وإلا النولون.
function dueFor(row, raw, K) {
  const r2n = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100;
  const rr = row || raw || {};
  if (rr.cinv != null && +rr.cinv > 0) return r2n(rr.cinv);                                   // ١) الفاتورة لو محسوبة
  if (rr.client_price != null && +rr.client_price > 0) return r2n(require('./paygate').clientTotalDue(rr));   // ٢) سعر النقلة + الإداري
  // ٣) الصف الخام: K.clientTotal، ولو رجّع null (نقلة مش في الحساب) نحسب من الريت × الكمية.
  //    وبعدها الإداري ٣٪ من الإعدادات — نفس مصدر الفاتورة. (PAYMENTS-REMAINING-NEGATIVE، ٣٠/١٢/٢٠٢٦)
  let base = row ? K.clientTotal(row) : K.clientTotal(raw);
  if (base == null || !(+base > 0)) {
    const cp = +rr.c_rate || 0, q = +rr.qty_plan || 1;
    if (cp > 0) base = cp * q;
  }
  if (base == null || !(+base > 0)) return null;
  let pct = 0;
  try { pct = Number(require('./adminfee').rateFor(rr.code)) || 0; } catch (e) { pct = 0; }
  // PAYMENTS-BASE-EXCLUDES-ADMIN-FEE (٣٠/١٢/٢٠٢٦): rateFor بترجع ٠ لما إعداد الحالة في sales_layer بيقول ٠،
  //   والإعداد الرسمي admin_fee_pct = 0.03. من غير الفولباك ده المتبقي بيفضل ٠ والدفعة تترفض.
  // ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: مفيش احتياطي مخفي): settingsAdminPct بقت ترفض لو الإعداد مش مسجّل.
  //   كان الـcatch الصامت ده بيحوّل الرفض لـpct = ٠ ⇒ الدفعة تترفض من غير سبب واضح.
  //   دلوقتي الرفض بيطلع برسالته بدل ما يضيع.
  if (!(pct > 0)) {
    try { pct = Number(require('./pricelayer').settingsAdminPct()) || 0; }
    catch (e) {
      const x = new Error('نسبة الإداري مش مسجّلة — الدفعة مرفوضة لحد ما تتسجّل في الإعدادات (' + ((e && e.message) || '') + ')');
      x.code = 'ADMIN_FEE_NOT_SET'; x.status = 409; throw x;
    }
  }
  return r2n(+base);   // M-436: الإداري جوّه سعر العميل — مفيش زيادة ٣٪ على أساس الدفع
}
module.exports = function createPayments(D) {
  const nowISO = () => new Date().toISOString();
  const fail = (status, msg) => { const e = new Error(msg); e.status = status; return e; };
  const KINDS = ['bank', 'wallet', 'cash', 'other'];
  const STATUSES = ['مدفوعة', 'معلقة', 'مرفوضة'];
  const r2 = (n) => Math.round(n * 100) / 100;

  // ١ يناير ٢٠٢٧: أعمدة الإلغاء والربط بقيد الدفتر على bol_payments — بتتضاف لوحدها على قاعدة قديمة (idempotent).
  //   ملاحظة: الربط مع paygate بيحصل بـledger.source_ref = 'PAY:<id>' (شغل رحلة ٩) — العمود ده للتلغي بس.
  let _payCols = null;
  function havePayCol(name) {
    try { if (!_payCols) _payCols = new Set(D.db.prepare('PRAGMA table_info(bol_payments)').all().map((c) => c.name)); return _payCols.has(name); }
    catch (e) { return false; }
  }
  function ensurePayCols() {
    try {
      const cols = D.db.prepare('PRAGMA table_info(bol_payments)').all().map((c) => c.name);
      if (!cols.length) return false;
      for (const [c, ty] of [['ledger_code', 'TEXT'], ['voided_at', 'TEXT'], ['voided_by', 'TEXT'], ['void_reason', 'TEXT']]) if (!cols.includes(c)) D.db.exec('ALTER TABLE bol_payments ADD COLUMN ' + c + ' ' + ty);
      _payCols = null;
      return true;
    } catch (e) { console.error('payments.ensurePayCols: ' + ((e && e.message) || e)); return false; }
  }

  const COLS = 'id,kind,label,number,holder,active,created_by,created_at,updated_by,updated_at';
  function channels(uid) {
    return D.db.prepare(`SELECT ${COLS} FROM pay_channels WHERE owner_user_id=? AND active=1 ORDER BY id`).all(uid);
  }

  // 2026-12-11 (قرار Main): قنوات الدفع الشخصية — القراءة للكل، الإنشاء/التعديل لأدوار محددة
  const CH_ROLES = require('./moneyroles').PAY_CHANNEL;
  const chOnly = (u) => { if (!CH_ROLES.includes(String(u.role || ''))) throw fail(403, 'إضافة أو تعديل قناة دفع للمحاسبة والإدارة والمبيعات بس'); };
  function addChannel(u, b) {
    chOnly(u);
    const kind = String(b.kind || '').trim();
    if (!KINDS.includes(kind)) throw fail(400, 'نوع القناة غير صحيح');
    const number = b.number == null ? null : String(b.number).trim();
    const label = b.label ? String(b.label).trim() : null;
    if (!label && !number) throw fail(400, 'اكتب اسم المحفظة/الحساب أو الرقم');
    const r = D.db.prepare('INSERT INTO pay_channels(owner_user_id,kind,label,number,holder,active,created_by,created_at) VALUES(?,?,?,?,?,1,?,?)')
      .run(u.id, kind, label, number, b.holder ? String(b.holder).trim() : null, u.username, nowISO());
    const id = Number(r.lastInsertRowid);
    D.audit(u.username, 'create', 'pay_channels', String(id), { kind, label, number_tail: number ? String(number).slice(-4) : null });
    return D.db.prepare(`SELECT ${COLS} FROM pay_channels WHERE id=?`).get(id);
  }

  function updateChannel(u, id, b) {
    chOnly(u);
    const row = D.db.prepare('SELECT * FROM pay_channels WHERE id=?').get(Number(id));
    if (!row) throw fail(404, 'قناة الدفع غير موجودة');
    if (row.owner_user_id !== u.id) throw fail(403, 'قناة الدفع ملك صاحب الحساب فقط — ممنوع تعديل قناة غيرك');
    const kind = b.kind == null ? row.kind : String(b.kind).trim();
    if (!KINDS.includes(kind)) throw fail(400, 'نوع القناة غير صحيح');
    const label = b.label == null ? row.label : String(b.label).trim();
    const number = b.number == null ? row.number : String(b.number).trim();
    const holder = b.holder == null ? row.holder : String(b.holder).trim();
    const active = b.active == null ? row.active : (b.active ? 1 : 0);
    D.db.prepare('UPDATE pay_channels SET kind=?,label=?,number=?,holder=?,active=?,updated_by=?,updated_at=? WHERE id=?')
      .run(kind, label, number, holder, active, u.username, nowISO(), row.id);
    D.audit(u.username, 'update', 'pay_channels', String(row.id), { kind, label, number_tail: number ? String(number).slice(-4) : null, active });
    return D.db.prepare(`SELECT ${COLS} FROM pay_channels WHERE id=?`).get(row.id);
  }

  function ownChannel(u, id) {
    if (id == null || id === '') return null;
    const ch = D.db.prepare('SELECT id,owner_user_id FROM pay_channels WHERE id=?').get(Number(id));
    if (!ch) throw fail(400, 'قناة الدفع غير موجودة');
    if (ch.owner_user_id !== u.id) throw fail(403, 'الدفعة تشير إلى قناة ليست لك');
    return ch.id;
  }

  //   المستحق الحقيقي من السيرفر: البوليصة (snapshot.client_total) أو النقلة (cinv) — لا من الطلب.
  function dueOf(o) {
    const cur = String(o.cur || '').trim() || 'EGP';
    if (o.bol_id != null && o.bol_id !== '') {
      //       السكيما الفعلية: العمود op_code لا operation
      const b = D.db.prepare('SELECT id,op_code AS operation,snapshot FROM bols WHERE id=?').get(Number(o.bol_id));
      if (!b) throw fail(400, 'البوليصة غير موجودة');
      let snap = {}; try { snap = JSON.parse(b.snapshot || '{}') || {}; } catch (e) { snap = {}; }
      // السكيما الفعلية: snapshot.money.client_total
      const mo = (snap && typeof snap.money === 'object' && snap.money) ? snap.money : snap;
      const t = (mo.client_total != null && mo.client_total !== '') ? Number(mo.client_total) : null;
      // PAYMENTS-BASE-EXCLUDES-ADMIN-FEE (٣٠/١٢/٢٠٢٦): الدفعة على البوليصة كانت بتتقارن بـsnapshot.client_total
      //   (٢١٬٥٠٠) بينما مستحق العميل على النقلة ٢٢٬١٤٥ (فيه الإداري ٣٪) ⇒ دفعة ٦٤٥ تترفض. لو البوليصة مربوطة
      //   بنقلة، السقف = مستحق النقلة من نفس الدالة الواحدة (dueFor)، وأكبر من الاتنين.
      let _dueV = Number.isFinite(t) ? r2(t) : null;
      try {
        if (b.operation) {
          const _op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(b.operation));
          if (_op) { const _td = dueFor(null, _op, require('./compute')); if (_td != null && (_dueV == null || _td > _dueV)) _dueV = r2(_td); }
        }
      } catch (e) { }
      return { cur: String(mo.currency || cur).trim() || cur, due: _dueV, bol_id: b.id, operation: b.operation || null };
    }
    if (o.operation) {
      // قرار محمد 2026-12-16: المستحق = النولون (سعر الوحدة × الكمية) + المصاريف المتفق عليها + العطلات.
      // الحساب في مكان واحد فقط: K.clientTotal على الصف المحسوب (نفس الذي تستخدمه البوليصة والشاشات).
      const K = require('./compute');
      const raw = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(o.operation));
      if (!raw) throw fail(400, 'النقلة غير موجودة');
      const R = K.computeAll();
      const row = (R.operations || []).find(x => String(x.code) === String(raw.code)) || null;
      // PAYMENTS-CAP-INCLUDES-ADMIN-FEE (٣٠/١٢/٢٠٢٦): السقف = مستحق العميل زي الفاتورة (cinv، فيه الإداري ٣٪)
      //   مش K.clientTotal = سعر النقلة الخام. كان الرسم الإداري (٦٤٥ على ٢١٬٥٠٠) مستحيل يتسجل.
      let t = null;
      if (row) t = dueFor(row, null, K);
      else {
        // الصف المحسوب غير موجود (نقلة جديدة لم تدخل بعد دورة الحساب): نحسب بالنولون + المصاريف.
        // ولو عليها عطلات محتاجة الحساب المحسوب، منرجعش رقم ناقص — بنرفض لحد ما الحساب يتحدّث.
        if (K.detHas && K.detHas(raw)) return { cur: String(raw.c_cur || cur).trim() || cur, due: null, operation: raw.code };
        // PAYMENTS-BASE-EXCLUDES-ADMIN-FEE (٣٠/١٢/٢٠٢٦): الصف الخام مش في computeAll (نقلة فحص) — لازم نفس دالة
        //   المستحق الواحدة dueFor (ريت × كمية + الإداري ٣٪) بدل K.clientTotal اللي بترجّع الصافي بس.
        t = dueFor(null, raw, K);
      }
      const c = String((row && row.c_cur) || raw.c_cur || cur).trim() || cur;
      return { cur: c, due: (t != null && Number.isFinite(+t)) ? r2(+t) : null, operation: raw.code };
    }
    throw fail(400, 'لازم بوليصة أو عملية');
  }
  function paidOn(scope) {
    const w = ["status='مدفوعة'", 'cur=?'], p = [scope.cur];
    if (scope.bol_id != null) { w.push('bol_id=?'); p.push(scope.bol_id); } else { w.push('operation=?'); p.push(scope.operation); }
    if (havePayCol('voided_at')) w.push("COALESCE(voided_at,'')=''");   // ١ يناير ٢٠٢٧: الدفعة الملغية ما بتتحسبش مدفوعة
    return r2(Number((D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE ' + w.join(' AND ')).get(...p) || {}).s || 0));
  }

  function addPayment(u, b, idemKey) {   // PAY-IDEM-NEW-KEY (٣١ ديسمبر ٢٠٢٦): المفتاح بيوصل هنا كمان
    ensurePayCols();   // ١ يناير ٢٠٢٧: عمود ledger_code لازم يكون موجود قبل ما نكتب الدفعة
    const amount = Number(b.amount);
    if (!(amount > 0)) throw fail(400, 'المبلغ لازم يكون أكبر من صفر');
    const cur = String(b.cur || '').trim();
    if (!cur) throw fail(400, 'العملة مطلوبة');
    const paid_at = String(b.paid_at || '').trim();
    if (!paid_at) throw fail(400, 'التاريخ والوقت مطلوبين');
    // PAYMENT-IDEMPOTENCY (٣٠/١٢/٢٠٢٦): نفس الدفعة (نفس النقلة/البوليصة + المبلغ + العملة + التاريخ + المرجع)
    //   كانت بتتسجل مرتين لما الزرار يتداس تاني (حصل فعلًا: صفين ٨ ثواني بينهم على OP-2026-130068).
    // PAY-IDEM-NEW-KEY (٣١ ديسمبر ٢٠٢٦): العميل اللي بيدفع قسطين بنفس المبلغ في نفس اللحظة كان بيتقفل له
    // الزر (٤٠٩) لأن الحارس ده بيمسك «نفس النقلة + المبلغ + الوقت + المرجع» بغض النظر عن مفتاح منع التكرار.
    // المنع دلوقتي بيتطبّق **بس** لما مفيش مفتاح (نداء قديم/دوسة مزدوجة). لو العميل/التطبيق بعت مفتاح جديد،
    // ده تصريح صريح إن دي عملية تانية — ومنع التكرار الحقيقي مسؤولية idem.once على نفس المفتاح.
    { let _dup = null;
      try { _dup = D.db.prepare("SELECT id FROM bol_payments WHERE COALESCE(bol_id,-1)=COALESCE(?,-1) AND COALESCE(operation,'')=COALESCE(?,'') AND amount=? AND cur=? AND paid_at=? AND COALESCE(ref,'')=COALESCE(?,'') LIMIT 1")
        .get(b.bol_id == null ? null : Number(b.bol_id), b.operation ? String(b.operation) : null, r2(amount), cur, paid_at, b.ref ? String(b.ref).trim() : null); } catch (e) { _dup = null; }
      if (_dup && !String(idemKey || '').trim()) throw fail(409, 'الدفعة دي مسجلة بالفعل (رقم ' + _dup.id + ') — مش هتتسجل مرتين');
      if (_dup && String(idemKey || '').trim()) { try { D.audit(u && u.username, 'payment_duplicate_suspected', 'bol_payments', String(_dup.id), { op: b.operation || null, amount: r2(amount), cur, paid_at, idem_key: String(idemKey).slice(0, 40) }); } catch (e) { } } }
    const status = String(b.status || 'مدفوعة').trim();
    if (!STATUSES.includes(status)) throw fail(400, 'حالة الدفع غير صحيحة');
    const inCh = ownChannel(u, b.in_channel_id), outCh = ownChannel(u, b.out_channel_id);
    // موجة ١: الدفعة مبتزيدش عن المتبقي المحسوب من السيرفر
    const scope = dueOf({ bol_id: b.bol_id, operation: b.operation, cur });
    if (scope.due == null) throw fail(400, 'لا مستحق محسوب على ' + (scope.bol_id ? 'البوليصة' : 'النقلة') + ' — سجّل السعر الأول');
    const remaining = r2(scope.due - paidOn(scope));
    if (amount > remaining + 0.01) throw fail(400, 'الدفعة ' + r2(amount) + ' ' + cur + ' أكبر من المتبقي ' + remaining + ' ' + cur + '. سجّل الزيادة كرصيد دائن.');
    const r = D.db.prepare(`INSERT INTO bol_payments(bol_id,operation,amount,cur,paid_at,ref,status,payer,in_channel_id,out_channel_id,note,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      b.bol_id == null ? null : Number(b.bol_id), b.operation ? String(b.operation) : null,
      r2(amount), cur, paid_at, b.ref ? String(b.ref).trim() : null, status,
      b.payer ? String(b.payer).trim() : null, inCh, outCh, b.note ? String(b.note) : null, u.username, nowISO());
    const id = Number(r.lastInsertRowid);
    D.audit(u.username, 'create', 'bol_payments', String(id), { amount: r2(amount), cur, ref: b.ref || null, status });
    // PAYMENTS-LEDGER-SINGLE-SOURCE (٣١ ديسمبر ٢٠٢٦): الدفعة كانت بتتسجل في bol_payments وبس، وcompute.js:571
    //   بيحسب «المحصّل المعتمد» من ledger ⇒ رقمين مختلفين للتحصيل: بوابة التسليم تشوف مبلغ وصرف المورد يشوف صفر.
    //   بقى كل دفعة مؤكدة على نقلة بتعمل بند تحصيل في الليدجر (بطرف العميل ونفس العملة)، وbol_payments زي ما هو.
    try {
      try { D.audit(u.username, 'payment_ledger_probe', 'bol_payments', String(id), { status: String(status), operation: b.operation || null, cur }); } catch (e0) { require('./procsafe').note('swallowed_audit', e0, { where: 'payments.addPayment.probe' }); }
      if (status === 'مدفوعة' && b.operation) {
        const _op = D.db.prepare('SELECT o.code AS code, o.is_test AS is_test, f.client AS client FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(String(b.operation));
        if (_op && _op.client) {
          const _lg = D.insert('ledger', {
            date: nowISO().slice(0, 10), type: 'تحصيل من عميل', party: String(_op.client), operation: String(_op.code),
            net: r2(amount), currency: cur, ref_no: b.ref ? String(b.ref).trim().slice(0, 80) : null,
            // PAY-LEDGER-LINK (١ يناير ٢٠٢٧ — قرار محمد 329166478): ربط ثابت بين الدفعة وقيدها في الليدجر.
            //   البوابة (paygate.paidFor) كانت بتجمع قيود الليدجر **و** bol_payments، فأي دفعة بعد ٣١ ديسمبر
            //   كانت بتتحسب مرتين (العميل يبان دافع ضعف اللي دفع). الربط بعمود مش بنص في الملاحظات،
            //   وref_no بيفضل مرجع الدفعة الحقيقي (البنك/الإيصال) زي ما هو.
            source_ref: 'PAY:' + id,
            pay_proof: 'مرجع', pay_by: u.name || u.username, pay_at: nowISO().slice(0, 10), review: 'معتمد',
            is_test: Number(_op.is_test) ? 1 : 0,
            notes: ('تحصيل على النقلة ' + _op.code + ' (دفعة ' + id + ')').slice(0, 400),
          }, u.username);
          D.audit(u.username, 'payment_ledger', 'bol_payments', String(id), { operation: _op.code, ledger: _lg, amount: r2(amount), cur });
          // ١ يناير ٢٠٢٧: كود القيد بيتحفظ على الدفعة — الإلغاء بيلاقي القيد بيه ويلغيه جوّه نفس المعاملة
          if (_lg) D.db.prepare('UPDATE bol_payments SET ledger_code=? WHERE id=?').run(String((_lg && (_lg.code || _lg)) || ''), id);
        }
      }
    } catch (e) { try { D.audit(u.username, 'payment_ledger_fail', 'bol_payments', String(id), { err: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_audit', e2, { where: 'payments.addPayment.ledger_fail' }); } }
    return { id };
  }

  function listPayments(f = {}) {
    const w = [], p = [];
    if (f.operation) { w.push('operation=?'); p.push(String(f.operation)); }
    if (f.bol_id) { w.push('bol_id=?'); p.push(Number(f.bol_id)); }
    if (f.ref) { w.push('ref LIKE ?'); p.push('%' + String(f.ref).trim() + '%'); }
    if (f.from) { w.push('paid_at >= ?'); p.push(String(f.from)); }
    if (f.to) { w.push('paid_at <= ?'); p.push(String(f.to)); }
    if (f.status) { w.push('status=?'); p.push(String(f.status)); }
    const extra = [havePayCol('ledger_code') ? 'ledger_code' : null, havePayCol('voided_at') ? 'voided_at' : null, havePayCol('voided_by') ? 'voided_by' : null, havePayCol('void_reason') ? 'void_reason' : null].filter(Boolean);
    const sql = 'SELECT id,bol_id,operation,amount,fee,cur,paid_at,ref,status,payer,in_channel_id,out_channel_id,note,created_by,created_at' + (extra.length ? ',' + extra.join(',') : '') + ' FROM bol_payments'
      + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY paid_at DESC, id DESC LIMIT ?';
    return D.db.prepare(sql).all(...p, Math.min(Number(f.limit) || 200, 1000));
  }

  function summary(o = {}) {
    const cur = String(o.cur || '').trim();
    if (!cur) throw fail(400, 'العملة مطلوبة');
    const w = ["status='مدفوعة'", 'cur=?'], p = [cur];
    if (o.bol_id) { w.push('bol_id=?'); p.push(Number(o.bol_id)); }
    else if (o.operation) { w.push('operation=?'); p.push(String(o.operation)); }
    else throw fail(400, 'لازم بوليصة أو عملية');
    const scope = dueOf(o);
    if (scope.due == null) throw fail(400, 'لا مستحق محسوب');
    const paid = paidOn(scope);
    return { cur: scope.cur, due: scope.due, paid, remaining: r2(scope.due - paid) };
  }

  // ١ يناير ٢٠٢٧ (عيب فلوس على برود): دفعة البوليصة كان مالهاش أي مسار إلغاء، وقيد التحصيل اللي بتكتبه
  //   في الدفتر كان بيفضل حي. نفس نمط إلغاء دفعة الفاتورة وإيصال العربون: القيد بيتلغي جوّه نفس D.tx.
  function voidPayment(u, id, b) {
    ensurePayCols();
    const p = D.db.prepare('SELECT * FROM bol_payments WHERE id=?').get(Number(id));
    if (!p) throw fail(404, 'الدفعة غير موجودة');
    if (String(p.voided_at || '')) throw fail(400, 'الدفعة ملغية بالفعل — ' + p.voided_at);
    if (String(p.status || '') !== 'مدفوعة') throw fail(400, 'الإلغاء للدفعة المدفوعة بس — الحالة: ' + p.status);
    const why = String((b && b.reason) || '').trim().slice(0, 300);
    if (why.length < 5) throw fail(400, 'اكتب سبب الإلغاء (٥ حروف على الأقل)');
    let lc = String(p.ledger_code || '').trim();
    if (!lc) {
      // صف قديم قبل ما العمود يتخزن: مطابقة وحيدة بس (النقلة + المبلغ + العملة + «(دفعة <id>)» في الملاحظات)
      const cand = ledgerForPayment(p);
      if (cand.ambiguous) throw fail(400, 'يوجد ' + cand.ambiguous + ' قيود في الدفتر تنطبق على الدفعة ' + p.id + ' ومش عارف أختار — راجع الدفتر قبل الإلغاء');
      lc = cand.code || '';
    }
    let out = null;
    D.tx(() => {
      if (lc) {
        const l = D.db.prepare("SELECT code, COALESCE(void,'') AS v FROM ledger WHERE code=?").get(lc);
        if (!l) throw fail(400, 'قيد الدفعة (' + lc + ') مش موجود في دفتر اليومية — الإلغاء اتوقف عشان الكشف والفاتورة يفضلوا متطابقين');
        const already = String(l.v).trim() === 'نعم';
        if (!already) D.db.prepare("UPDATE ledger SET void='نعم', notes=COALESCE(notes,'')||' — ملغى: '||? WHERE code=?").run(why, lc);
        out = { code: lc, already_void: already };
      } else {
        out = { code: null, no_ledger: true };   // دفعة بلا قيد (بوليصة من غير نقلة) — مفيش قيد يتلغي
      }
      D.db.prepare('UPDATE bol_payments SET voided_at=?, voided_by=?, void_reason=?, ledger_code=? WHERE id=?')
        .run(nowISO(), u.username, why, lc || (p.ledger_code || null), Number(p.id));
      D.audit(u.username, 'bol_payment_void', 'bol_payments', String(p.id), { amount: r2(p.amount), cur: p.cur, operation: p.operation || null, ledger: out.code, reason: why });
    });
    D.bump();
    return { ok: true, id: Number(p.id), ledger: out };
  }
  // قيد الدفعة لو العمود لسه مش متخزن — مطابقة وحيدة، وإلا غموض صريح
  function ledgerForPayment(p) {
    try {
      const rows = D.db.prepare("SELECT code FROM ledger WHERE type='تحصيل من عميل' AND operation=? AND ROUND(COALESCE(net,0),2)=ROUND(?,2) AND UPPER(COALESCE(currency,''))=UPPER(COALESCE(?,'')) AND COALESCE(notes,'') LIKE ?").all(String(p.operation || ''), r2(p.amount), String(p.cur || ''), '%(دفعة ' + Number(p.id) + ')%');
      if (rows.length === 1) return { code: String(rows[0].code) };
      return { code: null, ambiguous: rows.length };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'payments.ledgerForPayment' }); return { code: null }; }
  }

  return { KINDS, STATUSES, channels, addChannel, updateChannel, addPayment, listPayments, summary, voidPayment };
};
module.exports.dueFor = dueFor;   // PAYMENTS-REMAINING-NEGATIVE: دالة مستحق النقلة الواحدة (مصدَّرة للتيست)
