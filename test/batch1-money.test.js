'use strict';
// ============================================================================
// test/batch1-money.test.js — دفعة الفلوس الأولى من صفوف «no-test» في الشيت.
//   كل قسم = صف واحد في «كل البنود — مرتب» بكوده، والفحص سلوكي: بينفّذ ويعاير النتيجة.
//   مقاس على برود df069f5140 (٣١ ديسمبر ٢٠٢٦).
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('BATCH1-MONEY');
const H = require('./_evharness').boot('batch1money');
const D = H.D;

function ensureMoneyConfirms() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS money_confirms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT NOT NULL, entity_id TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
    reason TEXT, requested_by TEXT, requested_at TEXT, confirmed_by TEXT, confirmed_at TEXT)`);
}

(async () => {
  // ===== 2651 · PAYTRANSFER-EXPIRE-ZERO =====
  // تحويل معلّق فاتت مهلته لازم يترفض تلقائيًا ويتسجل، وفشل الفحص نفسه لازم يرجع -1 مش صفر.
  try {
    ensureMoneyConfirms();
    const PT = require(path.join(ROOT, 'paytransfer'));
    PT.ensure();
    const old = new Date(Date.now() - 48 * 3600e3).toISOString();
    const tid = Number(D.db.prepare("INSERT INTO client_transfers(operation,party,amount,cur,channel,ref_no,transfer_ref,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run('OP-2651', 'P-2651', 1000, 'EGP', 'تحويل بنكي', 'REF-2651', 'TR-2651', PT.PENDING, 'test', D.now()).lastInsertRowid);
    D.db.prepare("INSERT INTO money_confirms(entity,entity_id,amount,cur,reason,requested_by,requested_at) VALUES(?,?,?,?,?,?,?)")
      .run('client_transfers', String(tid), 1000, 'EGP', 'تأكيد تحويل', 'test', old);
    const n1 = PT.expireConfirms();
    N.ok(n1 === 1, 'تحويل فاتت مهلته ⇒ expireConfirms بيرجّع ١', n1);
    const row = D.db.prepare('SELECT status,decided_by,decision_note FROM client_transfers WHERE id=?').get(tid) || {};
    N.ok(row.status === PT.REJECTED, 'التحويل اترفض تلقائيًا', row.status);
    N.ok(row.decided_by === 'system', 'القرار مسجل باسم system', row.decided_by);
    const left = D.db.prepare("SELECT COUNT(*) c FROM money_confirms WHERE entity='client_transfers' AND entity_id=?").get(String(tid)) || {};
    N.ok(Number(left.c) === 0, 'صف التأكيد اتشال بعد القرار', left.c);
    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_transfer_expired' AND code=?").get(String(tid)) || {};
    N.ok(Number(aud.c) >= 1, 'سطر تدقيق للانتهاء', aud.c);
    const n2 = PT.expireConfirms();
    N.ok(n2 === 0, 'نداء تاني ⇒ صفر (مفيش حاجة انتهت)', n2);
    const orig = D.db.prepare.bind(D.db);
    D.db.prepare = function (sql) { if (/FROM money_confirms/.test(String(sql))) throw new Error('forced-expire-fail'); return orig(sql); };
    let n3; try { n3 = PT.expireConfirms(); } finally { D.db.prepare = orig; }
    N.ok(n3 === -1, 'لو الفحص نفسه وقع ⇒ -1 (مش صفر كدب)', n3);
    const aud2 = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_transfer_expire_failed'").get() || {};
    N.ok(Number(aud2.c) >= 1, 'فشل الفحص بيتسجل في التدقيق', aud2.c);
  } catch (e) { N.ok(false, 'PAYTRANSFER-EXPIRE-ZERO وقع', String((e && e.message) || e)); }

  // ===== 2653 · PAY-GATE-IN-WARN-MODE =====
  // البوابة في وضع warn بتسجل ومش بتمنع · block بتمنع ٤٠٩ · off بتسيب.
  try {
    const PG = require(path.join(ROOT, 'paygate'));
    const K = require(path.join(ROOT, 'compute'));
    H.ins('operations', { code: 'OP-2653', client_price: 10000, cinv: 10000, c_cur: 'جنيه', status: 'في الطريق', c_class: 'شركة' });
    // أعمدة الفلوس على النقلة (client_price/cinv) مش أعمدة فيزيائية في جدول operations هنا —
    //    بتيجي من طبقة الحساب، فبنمرر صف النقلة بشكلها اللي البوابة بتقراه (نفس طريقة uj-money-gates).
    const opRow = { code: 'OP-2653', status: 'في الطريق', client_price: 10000, cinv: 10000, c_cur: 'جنيه', c_class: 'شركة' };
    const comp = { maps: { ops: new Map([['OP-2653', opRow]]) } };
    D.setSetting('load_pay_gate_mode', 'warn');
    let r = null, threw = null;
    try { r = PG.guard('OP-2653', { username: 'qa-warn', role: 'admin' }, {}, comp); } catch (e) { threw = e; }
    N.ok(!threw && r && r.warn === true, 'وضع warn: البوابة بتعدّي وبتعلّم warn', threw ? String(threw.message) : JSON.stringify(r && { warn: r.warn, missing: r.missing }));
    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='load_pay_gate_warn' AND code=?").get('OP-2653') || {};
    N.ok(Number(aud.c) >= 1, 'وضع warn: التحاوز اتسجل في التدقيق', aud.c);
    N.ok(r && r.missing > 0, 'وضع warn: المبلغ الناقص محسوب ومبلّغ عنه', JSON.stringify(r));
    D.setSetting('load_pay_gate_mode', 'block');
    threw = null; try { PG.guard('OP-2653', { username: 'qa-warn', role: 'admin' }, {}, comp); } catch (e) { threw = e; }
    N.ok(!!threw && threw.status === 409 && threw.code === 'PAY_GATE', 'وضع block: بتمنع ٤٠٩ PAY_GATE', threw ? threw.status + ' ' + threw.code : 'مفيش رمي');
    D.setSetting('load_pay_gate_mode', 'off');
    threw = null; let r2 = null;
    try { r2 = PG.guard('OP-2653', { username: 'qa-warn', role: 'admin' }, {}, comp); } catch (e) { threw = e; }
    N.ok(!threw && r2 && r2.ok === true && r2.why === 'OFF', 'وضع off: بيسيبها (why=OFF)', threw ? String(threw.message) : JSON.stringify(r2 && r2.why));
    D.setSetting('load_pay_gate_mode', 'block');
  } catch (e) { N.ok(false, 'PAY-GATE-IN-WARN-MODE وقع', String((e && e.message) || e)); }

  // ===== 2583 · PAY-METHOD-UNVALIDATED =====
  // وسيلة الدفع نص حر («شيك مؤجل ٩٠ يوم») لازم تترفض على دفعة الفاتورة، والمعتمدة تتقبل.
  try {
    const cookie = H.sess(H.user('qa-acc-2583', 'admin'));
    H.ins('invoices', { invoice_no: 'INV-2583', party_code: 'P-2583', party_name: 'عميل ٢٥٨٣', issue_date: '2026-12-31', currency: 'جنيه', subtotal: 1000, vat_rate: 0, vat_amount: 0, total: 1000, status: 'صادرة', created_at: D.now() });
    let r = await H.call('POST', '/api/invoices/INV-2583/payments', { cookie, body: { amount: 100, method: 'شيك مؤجل ٩٠ يوم' } });
    N.ok(r.status === 400 && /غير معتمدة/.test(String(r.body)), 'وسيلة دفع مش في القايمة ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 130));
    const cnt = D.db.prepare("SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no='INV-2583'").get() || {};
    N.ok(Number(cnt.c) === 0, 'ومفيش دفعة اتسجلت بالوسيلة الغلط', cnt.c);
    r = await H.call('POST', '/api/invoices/INV-2583/payments', { cookie, body: { amount: 100, method: 'تحويل بنكي' } });
    N.ok(r.status === 200, 'وسيلة معتمدة ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 130));
  } catch (e) { N.ok(false, 'PAY-METHOD-UNVALIDATED وقع', String((e && e.message) || e)); }

  // ===== 2709 · PORTAL-PAYMENT-NO-IDEMPOTENCY =====
  // إعادة المحاولة بنفس مفتاح التكرار ما تسجلش دفعة تانية.
  try {
    const cookie = H.sess(H.user('qa-acc-2709', 'admin'));
    H.ins('invoices', { invoice_no: 'INV-2709', party_code: 'P-2709', party_name: 'عميل ٢٧٠٩', issue_date: '2026-12-31', currency: 'جنيه', subtotal: 5000, vat_rate: 0, vat_amount: 0, total: 5000, status: 'صادرة', created_at: D.now() });
    const key = 'idem-2709-a';
    const a = await H.call('POST', '/api/invoices/INV-2709/payments', { cookie, body: { amount: 1000, method: 'تحويل بنكي', idempotency_key: key } });
    const b = await H.call('POST', '/api/invoices/INV-2709/payments', { cookie, body: { amount: 1000, method: 'تحويل بنكي', idempotency_key: key } });
    N.ok(a.status === 200 && b.status === 200, 'نفس المفتاح مرتين ⇒ ٢٠٠ في الاتنين', a.status + '/' + b.status);
    N.ok(b.json && b.json.duplicate === true, 'النداء التاني بيرجع duplicate:true', b.json && JSON.stringify(b.json).slice(0, 120));
    const rows = D.db.prepare("SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no='INV-2709'").get() || {};
    N.ok(Number(rows.c) === 1, 'دفعة واحدة بس في القاعدة', rows.c);
    const paid = D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no='INV-2709'").get() || {};
    N.ok(Number(paid.s) === 1000, 'والمحصّل ١٠٠٠ مش ٢٠٠٠', paid.s);
  } catch (e) { N.ok(false, 'PORTAL-PAYMENT-NO-IDEMPOTENCY وقع', String((e && e.message) || e)); }

  // ===== 2711 · CLIENT-CHEQUE-PAYMENTS =====
  // شيك متسجل مش محصّل ما يتحسبش في المدفوع ولا يقلل المتبقي لحد ما يتحصّل.
  try {
    const cookie = H.sess(H.user('qa-acc-2711', 'admin'));
    H.ins('invoices', { invoice_no: 'INV-2711', party_code: 'P-2711', party_name: 'عميل ٢٧١١', issue_date: '2026-12-31', currency: 'جنيه', subtotal: 3000, vat_rate: 0, vat_amount: 0, total: 3000, status: 'صادرة', created_at: D.now() });
    const a = await H.call('POST', '/api/invoices/INV-2711/payments', { cookie, body: { amount: 1000, method: 'شيك' } });
    N.ok(a.status === 200, 'تسجيل دفعة بشيك ⇒ ٢٠٠', a.status + ' ' + String(a.body).slice(0, 120));
    const pid = a.json && a.json.payment_id;
    let b = await H.call('GET', '/api/invoices/INV-2711', { cookie });
    let row = (b.json && (b.json.invoice || b.json)) || {};
    N.ok(Number(row.paid || 0) === 0, 'شيك لسه ماتحصّلش ⇒ المدفوع صفر', JSON.stringify({ paid: row.paid, out: row.outstanding }).slice(0, 100));
    N.ok(Number(row.outstanding || 0) === 3000, 'والمتبقي ٣٠٠٠ زي ما هو', row.outstanding);
    D.db.prepare("UPDATE invoice_payments SET collected_at=? WHERE id=?").run(D.now(), Number(pid));
    b = await H.call('GET', '/api/invoices/INV-2711', { cookie });
    row = (b.json && (b.json.invoice || b.json)) || {};
    N.ok(Number(row.paid || 0) === 1000, 'بعد التحصيل ⇒ المدفوع ١٠٠٠', row.paid);
    N.ok(Number(row.outstanding || 0) === 2000, 'والمتبقي ٢٠٠٠', row.outstanding);
  } catch (e) { N.ok(false, 'CLIENT-CHEQUE-PAYMENTS وقع', String((e && e.message) || e)); }

  // ===== 2602 · CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO =====
  // الافتراضي صفر: بيع آجل من غير حد مسجل = ممنوع · بعد تسجيل الحد = مسموح لحد الحد · كاش مايقراش الحد.
  try {
    const CG = require(path.join(ROOT, 'credit-gate'));
    H.ins('parties', { code: 'P-2602', name: 'عميل ٢٦٠٢', type: 'عميل مباشر', status: 'نشط', reg_date: '2026-12-31' });
    const cash = CG.evaluate('P-2602', 1000, { payTerms: 'فوري' });
    N.ok(cash && cash.terms !== 'credit' && cash.ok === true, 'شروط كاش ⇒ البوابة تعدّي من غير حد', cash && JSON.stringify({ ok: cash.ok, terms: cash.terms }));
    const credit0 = CG.evaluate('P-2602', 1000, { payTerms: 'آجل ٣٠ يوم' });
    N.ok(credit0 && credit0.over === true, 'آجل من غير حد مسجل ⇒ ممنوع (الافتراضي صفر)', credit0 && JSON.stringify({ over: credit0.over, limit: credit0.limit }));
    N.ok(credit0 && /مفيش حد ائتماني/.test(String(credit0.msg || '')), 'والرسالة بتقول مفيش حد ائتماني', credit0 && String(credit0.msg).slice(0, 90));
    D.db.prepare("UPDATE parties SET credit_limit=5000, credit_days=30 WHERE code='P-2602'").run();
    D.bump();
    const okNow = CG.evaluate('P-2602', 1000, { payTerms: 'آجل ٣٠ يوم' });
    N.ok(okNow && okNow.over === false && Number(okNow.limit) === 5000, 'بعد تسجيل حد ٥٠٠٠ ⇒ الطلب ١٠٠٠ يعدّي', okNow && JSON.stringify({ over: okNow.over, limit: okNow.limit }));
    const over = CG.evaluate('P-2602', 6000, { payTerms: 'آجل ٣٠ يوم' });
    N.ok(over && over.over === true, 'طلب ٦٠٠٠ على حد ٥٠٠٠ ⇒ ممنوع', over && JSON.stringify({ over: over.over, after: over.after }));
  } catch (e) { N.ok(false, 'CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO وقع', String((e && e.message) || e)); }

  // ===== 2670 · COLLECT-SWEEP-NEVER-RAN =====
  // مسح التحصيل لازم يكون له مدخل ينفّذ فعلًا، ومايتكررش في نفس اليوم.
  try {
    const CO = require(path.join(ROOT, 'collect'));
    N.ok(typeof CO.start === 'function', 'collect.start موجودة (كانت مش موجودة أصلًا)', typeof CO.start);
    const s1 = CO.start({ today: '2026-12-31', force: true });
    N.ok(!!s1 && (s1.ran === true || s1.reason === 'status-failed'), 'المسح بينفّذ أو يفشل بصوت عالي (مش صمت)', JSON.stringify(s1).slice(0, 150));
    if (s1 && s1.ran === true) {
      const last = (D.getSettings() || {})[CO.SWEEP_KEY];
      N.ok(String(last || '').slice(0, 10) === '2026-12-31', 'المسح سجّل آخر تشغيل بتاريخ اليوم في الإعدادات', String(last));
      const s2 = CO.start({ today: '2026-12-31' });
      N.ok(s2 && s2.ran === false && s2.reason === 'already-ran-today', 'نفس اليوم ⇒ مابيتكررش', JSON.stringify(s2).slice(0, 120));
      const s3 = CO.start({ today: '2027-01-01', force: true });
      N.ok(!!s3 && (s3.ran === true || s3.reason === 'status-failed'), 'يوم جديد ⇒ بينفّذ تاني (مش بيقفل خالص)', JSON.stringify(s3).slice(0, 120));
    } else {
      const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='collect_sweep_error'").get() || {};
      N.ok(Number(aud.c) >= 1, 'فشل المسح بيتسجل في التدقيق', aud.c);
    }
  } catch (e) { N.ok(false, 'COLLECT-SWEEP-NEVER-RAN وقع', String((e && e.message) || e)); }

  // ===== 2609 · REFERRAL-GATE-FAIL-CLOSED =====
  // مكافأة الإحالة تتوقف لو بوابة الدفع واقعة أو شايفة ناقص — والخطأ يقفل مش يفتح.
  try {
    const RF = require(path.join(ROOT, 'referral'));
    const closed = RF.payGateCheck('OP-2609', undefined);
    N.ok(closed && closed.ok === false, 'بوابة واقعة ⇒ المكافأة مقفولة (fail-closed)', JSON.stringify(closed).slice(0, 140));
    const missing = RF.payGateCheck('OP-2653', { maps: { ops: new Map([['OP-2653', { code: 'OP-2653', status: 'في الطريق', client_price: 10000, cinv: 10000, c_cur: 'جنيه' }]]) } });
    N.ok(missing && missing.checked === true && missing.ok === false && missing.missing > 0, 'البوابة شايفة ناقص ⇒ المكافأة مقفولة بالرقم', JSON.stringify(missing).slice(0, 140));
    H.ins('bol_payments', { operation: 'OP-2609', amount: 2000, cur: 'جنيه', status: 'مدفوعة', paid_at: D.now(), created_by: 'qa-2609', created_at: D.now() });
    const paid = RF.payGateCheck('OP-2609', { maps: { ops: new Map([['OP-2609', { code: 'OP-2609', status: 'في الطريق', client_price: 1000, cinv: 0, c_cur: 'جنيه' }]]) } });
    N.ok(paid && paid.checked === true && paid.ok === true, 'نقلة مسددة (cinv صفر) ⇒ المكافأة تعدّي', JSON.stringify(paid).slice(0, 140));
  } catch (e) { N.ok(false, 'REFERRAL-GATE-FAIL-CLOSED وقع', String((e && e.message) || e)); }

  // ===== 2657 · PAYREMIND-UTC-DAY =====
  // «النهارده» في التذكيرات يوم القاهرة مش يوم UTC.
  try {
    const PR = require(path.join(ROOT, 'payremind'));
    const RealDate = Date;
    const FIXED = RealDate.parse('2026-12-31T22:30:00Z');   // = ٢٠٢٧-٠١-٠١ ٠٠:٣٠ القاهرة
    let cairo = '';
    try {
      global.Date = class extends RealDate { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
      cairo = PR.todayCairo();
    } finally { global.Date = RealDate; }
    N.ok(cairo === '2027-01-01', '٠٠:٣٠ القاهرة = ١ يناير ⇒ todayCairo يرجّع 2027-01-01 مش يوم UTC', cairo);
    const utcDay = new RealDate(FIXED).toISOString().slice(0, 10);
    N.ok(utcDay === '2026-12-31', 'وفي UTC لسه ٣١ ديسمبر (يعني الحالتين مختلفتين فعلًا)', utcDay);
  } catch (e) { N.ok(false, 'PAYREMIND-UTC-DAY وقع', String((e && e.message) || e)); }

  // ===== محفظة العميل: 2718 · 2719 · 2708 · 2715 · 2716 =====
  try {
    const CW = require(path.join(ROOT, 'clientwallet'));
    const actor = { username: 'qa-wallet', role: 'admin' };
    H.ins('parties', { code: 'P-W1', name: 'عميل محفظة', type: 'عميل مباشر', status: 'نشط', reg_date: '2026-12-31' });
    const b0 = CW.balance('P-W1');
    N.ok(Number(b0.available) === 0, '2719 محفظة جديدة ⇒ المتاح صفر (مقروء من الرصيد نفسه)', JSON.stringify(b0).slice(0, 90));
    N.ok(Number(b0.pending_topups || 0) === 0, '2719 ومفيش شحن معلّق على محفظة جديدة', JSON.stringify(b0).slice(0, 90));
    H.ins('parties', { code: 'P-W2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', reg_date: '2026-12-31' });
    N.ok(Number(CW.balance('P-W2').available) === 0, '2719 ومحفظة طرف تاني مستقلة (صفر كمان)', '');
    let e1 = null; try { CW.topupCreate(actor, 'P-W1', { amount: 0, method: 'كاش' }); } catch (e) { e1 = e; }
    N.ok(!!e1 && e1.status === 400, '2708 شحن بصفر ⇒ ٤٠٠', e1 && e1.status + ' ' + e1.message);
    let e2 = null; try { CW.topupCreate(actor, 'P-W1', { amount: 1000, method: 'تحويل بنكي' }); } catch (e) { e2 = e; }
    N.ok(!!e2 && e2.status === 400 && /مرجع|العملية/.test(String(e2.message)), '2708 تحويل بنكي بدون مرجع ⇒ ٤٠٠', e2 && String(e2.message).slice(0, 90));
    CW.topupCreate(actor, 'P-W1', { amount: 1000, method: 'كاش' });
    const pend = D.db.prepare("SELECT * FROM wallet_topups WHERE party_code='P-W1' ORDER BY id DESC").get() || {};
    N.ok(pend.status === 'بانتظار التأكيد', '2708 الشحن اتسجل بانتظار التأكيد', pend.status);
    N.ok(Number(CW.balance('P-W1').available) === 0, '2718 الشحن المعلّق مش داخل المتاح', CW.balance('P-W1').available);
    CW.topupDecide({ username: 'qa-acc', role: 'admin' }, pend.id, true, 'إيداع كاش');
    N.ok(Number(CW.balance('P-W1').available) === 1000, '2718 بعد اعتماد الشحن ⇒ المتاح ١٠٠٠', CW.balance('P-W1').available);
    N.ok(Number(CW.balance('P-W2').available) === 0, '2719 فلوس P-W1 ماانتقلتش لمحفظة P-W2 (عزل)', CW.balance('P-W2').available);
    let e3 = null; try { CW.refundCreate(actor, 'P-W1', { amount: 5000 }); } catch (e) { e3 = e; }
    N.ok(!!e3 && e3.status === 400 && /المتاح/.test(String(e3.message)), '2716 استرجاع أكبر من المتاح ⇒ ٤٠٠', e3 && String(e3.message).slice(0, 90));
    CW.refundCreate(actor, 'P-W1', { amount: 300 });
    const rf = D.db.prepare("SELECT * FROM wallet_refunds WHERE party_code='P-W1' ORDER BY id DESC").get() || {};
    N.ok(rf.status === 'بانتظار الاعتماد' && Number(rf.amount) === 300, '2716 استرجاع ٣٠٠ في المتاح ⇒ طلب بانتظار الاعتماد', JSON.stringify({ s: rf.status, a: rf.amount }));
    N.ok(Number(CW.balance('P-W1').available) === 1000, '2716 والطلب المعلّق مابينقصش المتاح قبل الاعتماد', CW.balance('P-W1').available);
    CW.refundDecide({ username: 'qa-acc', role: 'admin' }, rf.id, true, 'استرجاع معتمد');
    N.ok(Number(CW.balance('P-W1').available) === 700, '2716 بعد اعتماد الاسترجاع ⇒ المتاح ٧٠٠', CW.balance('P-W1').available);
    H.ins('invoices', { invoice_no: 'INV-W1', party_code: 'P-W1', party_name: 'عميل محفظة', issue_date: '2026-12-31', currency: 'جنيه', subtotal: 600, vat_rate: 0, vat_amount: 0, total: 600, status: 'صادرة', created_at: D.now() });
    CW.payTrip(actor, 'P-W1', { invoice_no: 'INV-W1', idem: 'w1-a', amount: 600 });
    const after = Number(CW.balance('P-W1').available);
    N.ok(after === 100, '2715 دفع نقلة ٦٠٠ من المحفظة ⇒ المتاح ١٠٠ (بعد استرجاع ٣٠٠)', after);
    const dup = CW.payTrip(actor, 'P-W1', { invoice_no: 'INV-W1', idem: 'w1-a', amount: 600 });
    N.ok(dup && dup.duplicate === true, '2715 نفس مفتاح التكرار ⇒ duplicate مش خصم تاني', JSON.stringify(dup && { dup: dup.duplicate }).slice(0, 80));
    N.ok(Number(CW.balance('P-W1').available) === 100, '2715 والمتاح فضل ١٠٠ بعد المحاولة التانية', CW.balance('P-W1').available);
  } catch (e) { N.ok(false, 'محفظة العميل وقعت', String((e && e.message) || e)); }

  // ===== 2710 · FX-RULES =====
  // سعر الصرف محفوظ بتاريخ العملية، والتحويل للجنيه إجباري · وعملة بلا سعر = مفيش رقم (null) مش صفر.
  try {
    const FX = require(path.join(ROOT, 'fxcenter'));
    FX.ensure();
    H.ins('fx_rates', { currency: 'USD', rate_date: '2026-12-30', rate_to_egp: 50, is_test: 0, set_by: 'qa-fx' });
    H.ins('ledger', { code: 'LG-FX-1', date: '2026-12-31', type: 'تحصيل من عميل', party: 'P-FX', net: 100, currency: 'USD', void: 'لا', review: 'معتمد', is_test: 0 });
    H.ins('ledger', { code: 'LG-FX-2', date: '2026-12-31', type: 'تحصيل من عميل', party: 'P-FX', net: 200, currency: 'EUR', void: 'لا', review: 'معتمد', is_test: 0 });
    const out = FX.build({ url: '/api/fin/currency?from=2026-12-31&to=2026-12-31' }, 0);
    const usd = (out.centers || []).find((c) => String(c.currency_code) === 'USD') || {};
    N.ok(Number(usd.total_egp) === 5000, '١٠٠ دولار × سعر ٥٠ (محفوظ بتاريخ ٣٠ ديسمبر) ⇒ ٥٠٠٠ جنيه', JSON.stringify({ egp: usd.total_egp, orig: usd.total_original }).slice(0, 100));
    const eur = (out.centers || []).find((c) => String(c.currency_code) === 'EUR') || {};
    N.ok(eur.total_egp == null, 'يورو بلا سعر ⇒ مفيش رقم (null) مش صفر', JSON.stringify(eur.total_egp));
    N.ok(out.unified && out.unified.complete === false && !!out.unified.warning, 'الرقم الموحد مابيتعرضش كنهائي لما فيه عملة بلا سعر', JSON.stringify({ complete: out.unified && out.unified.complete }).slice(0, 80));
    N.ok(String(usd.first_rate_date) === '2026-12-30', 'التحويل استخدم سعر ٣٠ ديسمبر المحفوظ (مش سعر النهارده)', usd.first_rate_date);
    const eurCenter = (out.centers || []).find((c) => String(c.currency_code) === 'EUR') || {};
    N.ok(eurCenter.included_in_unified === false, 'مركز اليورو مستبعد من الرقم الموحد', JSON.stringify(eurCenter).slice(0, 110));
  } catch (e) { N.ok(false, 'FX-RULES وقع', String((e && e.message) || e)); }

  // ===== 2722 · INSTALMENTS-PER-ENTITY-FLAG =====
  // المفتاح مقفول افتراضيًا، وفتحه مايغيّرش أي قيمة محسوبة.
  try {
    const IM = require(path.join(ROOT, 'installments'));
    N.ok(IM.cfg().perEntity === false, 'المفتاح مقفول افتراضيًا (كل التقسيط على العميل)', String(IM.cfg().perEntity));
    const before = IM.cfg();
    D.setSetting('installments_per_entity', 1);
    const after = IM.cfg();
    N.ok(after.perEntity === true, 'بعد فتح المفتاح ⇒ perEntity = true', String(after.perEntity));
    N.ok(after.lateFeePct === before.lateFeePct && after.lateFeeGrace === before.lateFeeGrace && after.enabled === before.enabled, 'وفتح المفتاح ماغيّرش ولا قيمة محسوبة', JSON.stringify({ a: after.lateFeePct, b: before.lateFeePct }).slice(0, 80));
    D.setSetting('installments_per_entity', 0);
  } catch (e) { N.ok(false, 'INSTALMENTS-PER-ENTITY-FLAG وقع', String((e && e.message) || e)); }

  // ===== 2684 · PAPER-BOL-FEE =====
  // الرسم من الإعداد العام، ومفيش رقم مكتوب في الكود.
  try {
    const BF = require(path.join(ROOT, 'bolfee'));
    BF.ensure();
    D.setSetting('paper_bol_fee', 150);
    N.ok(Number(BF.defaultFee()) === 150, 'الرسم الافتراضي من الإعداد (١٥٠)', BF.defaultFee());
    H.ins('operations', { code: 'OP-BOL-1', status: 'في الطريق' });
    const f = BF.feeFor('OP-BOL-1');
    N.ok(Number(f.fee) === 150 && f.source === 'settings', 'نقلة من غير تعديل ⇒ الرسم العام ١٥٠', JSON.stringify({ fee: f.fee, src: f.source }).slice(0, 80));
  } catch (e) { N.ok(false, 'PAPER-BOL-FEE وقع', String((e && e.message) || e)); }

  // ===== 2680 · BOL-FEE-PER-ORDER-OVERRIDE =====
  // تعديل لكل نقلة بسبب ومين وامتى · صفر من غير اعتماد = رجوع للإعداد العام مش مجانًا.
  try {
    const BF = require(path.join(ROOT, 'bolfee'));
    const u = { username: 'qa-bol', role: 'admin' };
    BF.setOverride('OP-BOL-1', 250, 'اتفاق خاص مع العميل', u);
    const ov = BF.feeFor('OP-BOL-1');
    N.ok(Number(ov.fee) === 250 && ov.source === 'trip', 'تعديل ٢٥٠ على النقلة ⇒ الرسم ٢٥٠', JSON.stringify({ fee: ov.fee, src: ov.source }).slice(0, 80));
    N.ok(ov.override && String(ov.override.reason || '').length >= 5 && !!ov.override.set_by, 'التعديل متسجل بسبب ومين عدّله', JSON.stringify(ov.override).slice(0, 100));
    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE entity='op_bol_fee' OR action LIKE '%bol%'").get() || {};
    N.ok(Number(aud.c) >= 1, 'التعديل في سجل التدقيق', aud.c);
    let e0 = null; try { BF.setOverride('OP-BOL-1', 0, 'قصير', u); } catch (e) { e0 = e; }
    N.ok(!!e0 && e0.status === 400, 'صفر من غير اعتماد وسبب < ٥ حروف ⇒ ٤٠٠', e0 && e0.status + ' ' + String(e0.message).slice(0, 60));
    BF.clearOverride('OP-BOL-1', u);
    const back = BF.feeFor('OP-BOL-1');
    N.ok(Number(back.fee) === 150 && back.source === 'settings', 'بعد شيل التعديل ⇒ رجع للإعداد العام ١٥٠', JSON.stringify({ fee: back.fee, src: back.source }).slice(0, 80));
  } catch (e) { N.ok(false, 'BOL-FEE-PER-ORDER-OVERRIDE وقع', String((e && e.message) || e)); }

  N.done();
})();
