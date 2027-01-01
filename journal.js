'use strict';
// دفتر اليومية: قيود مدين / دائن مشتقة من حركة النظام نفسها (النقلات، العُهد، التحصيل والسداد، المستحقات اليدوية، المصروفات المعتمدة).
// لا بيانات جديدة تُخزن هنا: الدفتر عرض محاسبي لنفس الأرقام التي في كشوف الحساب، فرصيد أي عميل أو مورد هنا = رصيده في كشف حسابه.
//   فاتورة العميل   : أول ما النقلة تبقى تحت التشغيل ومتسعّرة        من ح/ العميل          إلى ح/ إيراد مؤجل + الضريبة
//   اعتراف الإيراد  : لحظة تسجيل التسليم مع إثبات تسليم مرفوع         من ح/ الإيراد المؤجل   إلى ح/ إيرادات النقل
//   فاتورة المورد   : تحت التسوية لحد اعتماد التسوية من الحسابات     من ح/ تكلفة النقل     إلى ح/ موردين تحت التسوية ← ثم ح/ المورد
//   عهدة السائق     : السائق استلم من العميل (عهدة)                 من ح/ المورد          إلى ح/ العميل
//   GET /api/journal?from=&to=&party=&q=&limit=
const M = require('./meta'); const K = require('./compute'); const D = require('./db'); const LZ = require('./lazyread');   // C-LAZY-TABLES-SILENT-EMPTY
const { N, round2, blank } = K;
const ACC = { ins_rev: 'إيرادات تأمين بضاعة', ins_cost: 'تكلفة تأمين بضاعة', ins_pay: 'مستحق لشركات التأمين', comm: 'إيرادات عمولات', wht_in: 'ضرائب مخصومة من العملاء (لنا عند المصلحة)', wht_out: 'ضرائب خصم وتحصيل (مستحقة للمصلحة)', tax_settle: 'تسويات ضريبية', rev: 'إيرادات النقل', vat: 'ضريبة القيمة المضافة', cost: 'تكلفة النقل', hold: 'موردين تحت التسوية', other_rev: 'إيرادات أخرى', other_cost: 'تكاليف موردين أخرى', exp: 'مصروفات عامة', wait: 'عُهد على نقلات غير مسعّرة', wo: 'إيرادات أوامر شغل لم تُنفذ بعد' };
const KIND = { wht: 'خصم ضريبي', vat: 'ضريبة مؤكدة', tax: 'سداد ضريبة', cinv: 'فاتورة عميل', sinv: 'فاتورة مورد', shold: 'فاتورة مورد (تحت التسوية)', cust: 'عهدة', recog: 'اعتراف إيراد', recv: 'تحصيل من عميل', pay: 'سداد لمورد', charge: 'مستحق يدوي', exp: 'مصروف عام' };
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد: قيد التأمين مستقل): نوع قيد لوحده عشان مايتحطّش جوه قيد الفاتورة
KIND.ins_hold = 'تأمين محجوز';
KIND.inst_inv = 'فاتورة أقساط'; KIND.inst_due = 'استحقاق قسط'; KIND.inst_pay = 'سداد قسط';
KIND.inst_cn = 'إشعار دائن أقساط'; KIND.inst_dn = 'إشعار مدين أقساط';
KIND.cn = 'إشعار دائن';   // UJ-CP-6.1: إشعار دائن للعميل (مستند credit_notes)
const ORDER = [KIND.ins_hold, KIND.inst_inv, KIND.inst_cn, KIND.inst_dn, KIND.inst_due, KIND.inst_pay, KIND.cn, KIND.cinv, KIND.recog, KIND.vat, KIND.shold, KIND.sinv, KIND.cust, KIND.charge, KIND.recv, KIND.pay, KIND.wht, KIND.tax, KIND.exp, 'توزيع أرباح الشركاء', 'صرف أرباح الشركاء'];

// UJ-INSTALL-LEDGER (2026-12-22): قيود الأقساط في الدفتر حسب إعداد install_ledger_mode.
//   off = مفيش قيود (الافتراضي — السلوك القديم بالحرف)
//   on_pay = مدين نقدية / دائن العميل عند كل سداد
//   invoice_on_contract = مدين العميل / دائن إيراد بالإجمالي وقت التعاقد + نقدية/عميل عند كل سداد
//   on_due_and_pay = مدين عميل / دائن إيراد عند كل استحقاق + نقدية/عميل عند كل سداد
// كل قيد متوازن بالبناء (مدين = دائن) ومفيش حذف ولا تعديل — الدفتر مشتق. أي قيد بتاريخ شهر مقفول مابيترحلش.
// UJ-ILM-01 (توجيه Main ٢٢ ديسمبر): مصدر واحد لوضع قيود التقسيط — installmode.plan() اللي شاشة الإعدادات بتكتب فيه.
// لو الموديول لسه مش مدموج على الفرع ده، بنرجع لإعداد settings بنفس الافتراضي invoice_on_contract (مفيش افتراضيين مختلفين).
const INSTALL_MODES = ['on_pay', 'invoice_on_contract', 'on_due_and_pay', 'off'];
const INSTALL_DEFAULT = 'invoice_on_contract';
let _imWarned = false;
function installModeOf() {
  // try/catch صريح: لو فرع installmode.js ماتدمجش قبل الفرع ده، require هيفشل — بنرجع للإعداد ونطبع تحذير مرة واحدة بس
  // (مش مع كل قيد) عشان الفرق يبان في اللوج بدل ما الافتراضي يختلف بصمت. الفرعين لازم يتدمجوا في نفس النشر.
  try {
    const IM = require('./installmode');
    if (IM && typeof IM.plan === 'function') { const m = String((IM.plan() || {}).mode || ''); if (INSTALL_MODES.includes(m)) return m; }
    if (!_imWarned) { _imWarned = true; try { console.warn('[journal] installmode موجود بس plan() مش راجع وضع معروف — رجعنا لإعداد settings'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:37' }); /* لا */ } }
  } catch (e) {
    if (!_imWarned) { _imWarned = true; try { console.warn('[journal] installmode.js مش متحمّل (' + ((e && e.message) || '') + ') — وضع قيود التقسيط بيتقرا من settings. لازم فرعي installmode وقيود التقسيط يتدمجوا في نفس النشر.'); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'journal.js:39' }); /* لا */ } }
  }
  let v = ''; try { v = String((D.getSettings() || {}).install_ledger_mode || ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:41' }); v = ''; }
  // SETTINGS-INVALID-MODE-SILENT-FALLBACK: وضع أقساط مش معروف كان بيرجع للافتراضي بصمت
  // = جدول سداد مختلف عن اللي حد قصده، بلا أي أثر. الافتراضي بيفضل، بس بيتسجل.
  if (INSTALL_MODES.includes(v)) { try { require('./setaudit').noteSet('install_ledger_mode'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:44' }); } return v; }
  if (v) { try { require('./db').audit('system', 'setting_invalid', 'settings', 'install_ledger_mode', { stored: v.slice(0, 60), used: INSTALL_DEFAULT, allowed: INSTALL_MODES }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'journal.js:45' }); } }
  try { require('./setaudit').noteFallback('install_ledger_mode', INSTALL_DEFAULT); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:46' }); }
  return INSTALL_DEFAULT;
}

function installmentEntries(plans, mode, opts) {
  if (!['on_pay', 'invoice_on_contract', 'on_due_and_pay'].includes(String(mode))) return [];   // off = مفيش أي قيد
  const o = opts || {}; const out = [];
  const invoices = o.invoices || [];
  const pname = o.pname || ((c) => String(c || ''));
  const locked = (d) => { try { return !!require('./periodlock').isLocked(d); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:55' }); return false; } };
  const accOf = (party) => ({ account: 'العملاء — ' + pname(party), group: 'العملاء', party });
  const cashAcc = (m) => ({ account: 'النقدية — ' + (m || 'غير محدد'), group: 'النقدية' });
  const add = (date, ref, kind, text, lines, extra) => {
    if (!date || locked(date)) return;
    const ls = lines.map(([a, d, cr]) => Object.assign({}, a, { debit: round2(N(d)), credit: round2(N(cr)) })).filter((l) => l.debit || l.credit);
    if (!ls.length) return;
    out.push(Object.assign({ date: String(date).slice(0, 10), ref, kind, text, lines: ls, cur: K.BASE }, extra || {}));
  };
  for (const pl of (plans || [])) {
    const cur = String(pl.currency || 'جنيه');
    const ex = { cur, plan: pl.code, party: pl.party };
    const rows = pl.installments || [];
    // (قرار محمد ٢٢ ديسمبر — الخيار ب): فاتورة واحدة بالإجمالي وقت التعاقد من جدول debt_invoices (مش من الخطة)،
    // ومفتاحها contract_ref — فلو العقد اتولد تاني مفيش فاتورة تانية. الإلغاء/التعديل = إشعار دائن/مدين بيفضل مستقل.
    if (mode === 'invoice_on_contract') for (const iv of invoices) {
      if (String(iv.plan) !== String(pl.code)) continue;
      const amt = N(iv.total); if (!(amt > 0)) continue;
      const k = String(iv.kind || 'فاتورة');
      const kind = k === 'إشعار دائن' ? KIND.inst_cn : k === 'إشعار مدين' ? KIND.inst_dn : KIND.inst_inv;
      const txt = (kind === KIND.inst_inv ? 'فاتورة أقساط ' : k + ' ') + (iv.contract_ref || pl.code) + ' — ' + pname(pl.party) + (iv.reason ? ' (' + iv.reason + ')' : '');
      const lines = kind === KIND.inst_cn
        ? [[{ account: ACC.rev, group: ACC.rev }, amt, 0], [accOf(pl.party), 0, amt]]   // إشعار دائن: تخفيض الإيراد والالتزام
        : [[accOf(pl.party), amt, 0], [{ account: ACC.rev, group: ACC.rev }, 0, amt]];  // فاتورة أو إشعار مدين: زيادة الالتزام والإيراد
      add(String(iv.issued_at || pl.contract_at || '').slice(0, 10), iv.contract_ref || pl.code, kind, txt, lines, ex);
    }
    if (mode === 'on_due_and_pay') for (const r of rows) add(String(r.due_date || '').slice(0, 10), pl.code + '/' + r.seq, KIND.inst_due, 'استحقاق قسط ' + r.seq + ' من ' + pl.code, [[accOf(pl.party), N(r.amount), 0], [{ account: ACC.rev, group: ACC.rev }, 0, N(r.amount)]], ex);
    for (const r of rows) { const paid = N(r.paid_amount); if (!(paid > 0)) continue;
      add(String(r.paid_at || r.due_date || '').slice(0, 10), pl.code + '/' + r.seq, KIND.inst_pay, 'سداد قسط ' + r.seq + ' من ' + pl.code, [[cashAcc('تحصيل'), paid, 0], [accOf(pl.party), 0, paid]], ex); }
  }
  return out;
}
// UJ-CP-6.1: فلتر بيانات الاختبار بمفتاح db.js الوحيد (is_test ممكن يتخزن '1.0')
// 2026-12-25 (NOTEST-FAIL-CLOSED): الفلتر مايتفكش لو الفحص وقع.
//   قبل كده أي خطأ هنا كان بيرجّع '' = الفلتر بيتشال = صفوف اختبار تدخل الدفتر في السكوت.
//   التمييز المهم: «الجدول مفيهوش عمود is_test» (شرعي — مفيش فلتر) ≠ «معرفناش نقرا الأعمدة» (نطبّق الفلتر الافتراضي).
function noTestSql(tb, alias) {
  const a = alias || tb;
  const fallback = () => ' AND (' + String("CAST(ifnull(is_test,'0') AS INTEGER)=0").replace(/\bis_test\b/g, a + '.is_test') + ') ';
  try {
    if (typeof D.isTestEnv === 'function' && D.isTestEnv()) return '';
    if (typeof D.testFilterOn === 'function' && !D.testFilterOn()) return '';
    if (typeof D.hasTestCol === 'function' && !D.hasTestCol(tb)) return '';
  } catch (e) {
    try { console.warn('[journal] فحص عمود is_test وقع لـ' + tb + ' — اتطبّق الفلتر الافتراضي'); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'journal.js:99' }); }
    try { require('./procsafe').note('notest_filter_check_failed', e, { where: 'journal.noTestSql', table: String(tb) }); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'journal.js:100' }); }
    return fallback();
  }
  // عمود is_test موجود فعلاً؟ لو الجدول نفسه مفيهوش العمود، الفلتر بيتشال (مش يتضاف ويتكسر).
  let cols = null;
  try { cols = new Set(D.db.prepare('PRAGMA table_info(' + tb + ')').all().map((c) => c.name)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:105' }); cols = null; }
  if (cols && !cols.has('is_test')) return '';
  return ' AND (' + String(D.TEST_FILTER_SQL || "CAST(ifnull(is_test,'0') AS INTEGER)=0").replace(/\bis_test\b/g, a + '.is_test') + ') ';
}

// 2026-12-24 (قرار main): الغياب المسموح لازم يكون صريح ومعلَّم — ممنوع جدول غايب يطلع صفر في السكوت.
// بنسجّل اسم الجدول الغايب، وأي خطأ مش «no such table» بيترمي زي ما هو (مفيش بلع عيوب).
let _missingLedger = [];
function noteMissingLedger(table, e) {
  const m = String((e && e.message) || '');
  if (!/no such table/i.test(m)) throw e;
  if (!_missingLedger.includes(table)) _missingLedger.push(table);
  console.error('ledger missing table: ' + table + ' — ' + m);
}
function build(opts) {
  _missingLedger = [];
  const c = K.computeAll(); const R = (opts && opts.showTest) ? c.R : K.dropTest(c.R);   // بيانات الاختبار مستثناة من الدفتر افتراضياً
  const par = c.maps.par, ops = c.maps.ops; const out = []; const viol = [];   // VAT-NO-HIDDEN-ANYWHERE: مخالفات الضريبة/التوازن في القيود
  const pname = (code) => { const p = par.get(code); return p ? p.name : (code || 'غير محدد'); };
  const cl = (code) => ({ account: 'العملاء — ' + pname(code), group: 'العملاء', party: code });
  const sp = (code) => ({ account: 'الموردين — ' + pname(code), group: 'الموردين', party: code });
  const hold = (code) => ({ account: ACC.hold + ' — ' + pname(code), group: ACC.hold, party: code });
  const g = (name, sub) => ({ account: sub ? `${name} — ${sub}` : name, group: name });
  const cash = (m) => g('النقدية', m || 'غير محدد');
  const add = (date, ref, kind, text, lines, extra) => {
    const ls = lines.map(([a, d, cr]) => Object.assign({}, a, { debit: round2(N(d)), credit: round2(N(cr)) })).filter(l => l.debit || l.credit); if (!ls.length) return;
    // VAT-NO-HIDDEN-ANYWHERE: كل قيد لازم يتوازن، وحساب الضريبة ما يكونش مدين —
    // أي ضريبة مدفوعة على العميل لازم يكون قدامها سطر على حساب الضريبة، مش مدفونة في الإيراد.
    const _chk = require('./vatguard').checkEntry({ lines: ls });
    const entry = Object.assign({ date: date || c.today, ref, kind, text, lines: ls, cur: K.BASE }, extra || {});   // كل قيد بعملة واحدة، وكل عملة دفترها لوحدها
    if (!_chk.ok) { entry.vat_violations = _chk.violations; viol.push({ ref, kind, violations: _chk.violations }); try { console.error('[journal] ضريبة مخفية/قيد مش متوازن — ' + ref + ': ' + _chk.violations.map(v => v.msg).join(' · ')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:135' });} }
    out.push(entry);
  };
  const route = (o) => [o.from_place, o.to_place].filter(Boolean).join(' ← ');
  // الاعتراف بالإيراد مربوط بحدث التسليم: النقلة المسلَّمة بإثبات فقط هي التي إيرادها معترف به. أي نقلة أخرى إيرادها مؤجل.
  const earned = (o) => !!(o._fin && o._pod > 0);
  const recogDate = (o) => o.delivery_date || o.start_date;
  // ---- النقلات: فاتورة العميل من أول يوم تشغيل، وفاتورة المورد تحت التسوية لحد الاعتماد ----
  // 2026-12-19 (مراجعة أمنية — بند 22 + قرار محمد): الفاتورة هي المرجع في الضريبة. أي نقلة ليها فاتورة صادرة،
  //   الدفتر بياخد أرقامها (الإجمالي/الضريبة/الصافي) بدل ما يحسبها لوحده — عشان مايبقاش لنفس النقلة رقمين.
  const _invOf = new Map();
  // 2026-12-25 (JOURNAL-INVOICE-SILENT): catch فاضي كان بيسيب _invOf فاضية لو قراءة الفواتير وقعت،
  // فالدفتر يحسب الإجمالي/الضريبة لوحده بدل الفاتورة = رقمين لنفس النقلة (عكس قرار محمد ١٩ ديسمبر).
  // noteMissingLedger: جدول غايب = مسجَّل ومعلَّم، وأي خطأ تاني بيترمي — مفيش بلع.
  // C-LAZY-TABLES-SILENT-EMPTY (قرار محمد M-223): جدول غايب بيتعمل ونقرا تاني (lazyread) — مش «ناقص» جنب رقم
  try { for (const _iv of LZ.withTable(() => D.db.prepare("SELECT op_code, invoice_no, subtotal, vat_amount, total FROM invoices WHERE status IN ('صادرة','مدفوعة') AND COALESCE(op_code,'')<>''").all(), 'journal.invoices')) _invOf.set(String(_iv.op_code), _iv); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:149' }); noteMissingLedger('invoices', e); }
  for (const o of R.operations) {
    // قرار main ٢٢ ديسمبر ٢٠٢٦: الفاتورة الصادرة حدث محاسبي — بتتقيد حتى لو النقلة لسه بانتظار
    // الموافقة الإدارية (_due=false). قبل كده القيد كان بيتخطى تماما، فكشف العميل مايطابقش الدفتر
    // (security-review ٢٢ب: «قيد فاتورة عميل للنقلة في الدفتر — 0»). أرقام القيد من الفاتورة نفسها (_iv).
    if (!o._due && !_invOf.has(String(o.code))) continue; const hasC = !blank(o.c_rate), hasS = !blank(o.s_rate); const CC = { cur: o.c_cur }, SC_ = { cur: o.s_cur };
    // 2026-12-25 (VAT-PER-BOL-QUESTION · VAT-NO-HIDDEN-ANYWHERE): الدفتر بيقرا سويتش البوليصة نفسها.
    // البوليصة مقفولة ⇒ مفيش ضريبة في الدفتر خالص (لا في مدين العميل ولا في حساب الضريبة).
    const _vatApplies = require('./vatguard').vatApplies(o);
    const _cVat = _vatApplies ? N(o.c_vat_amt) : 0, _kVat = _vatApplies ? N(o.k_vat_amt) : 0;
    const _bVat = (b) => (_vatApplies ? N(b.c_vat) : 0);
    // ١ يناير ٢٠٢٧: مفيش قيد عمولة لو العمولة مش محسوبة (ناقص سعر مورد) — القيد بصفر يلوّث الدفتر
    if (o._kx && o.kinv && o.commission_amt != null) add(o.start_date, o.code, KIND.cinv, `عمولة ديزل على النقلة ${o.code}`, [[cl(o.client), o.kinv, 0], [g(ACC.comm), 0, N(o.commission_amt)], [g(ACC.vat), 0, _kVat]], { cur: o.k_cur, operation: o.code, route: route(o) });   // العمولة بعملة غير عملة النقلة: قيد لوحده في دفتر عملتها
    // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 318108472 · 318119615): التأمين المحجوز من قسمة النقلة **pass-through** —
    // بيتحصّل ويتدفع للمؤمن، مش تكلفة على ديزل ولا على المالك. القيد على حساب مستقل:
    // من ح/ إيرادات النقل → إلى ح/ مستحق لشركات التأمين. (كان بيفضل مدفون جوه عمولة ديزل.)
    if (N(o.insurance_reserved) > 0) {
      add(o.start_date, o.code, KIND.ins_hold, `تأمين محجوز على النقلة ${o.code} (مستحق لشركات التأمين)`,
        [[g(ACC.rev), N(o.insurance_reserved), 0], [g(ACC.ins_pay), 0, N(o.insurance_reserved)]],
        { cur: o.c_cur, operation: o.code, route: route(o) });
    }
    if ((N(o.ins_price) || N(o.ins_cost)) && (D.getSettings().insurance_approval || {}).ok) { const ip = N(o.ins_price), ic = N(o.ins_cost), ex = { cur: o.c_cur, operation: o.code, route: route(o) };   // تأمين البضاعة: بيع للعميل (إيراد) وشراء من شركة التأمين (تكلفة ومستحق)، والفرق ربح الخدمة
      if (ip && hasC) add(o.start_date, o.code, KIND.cinv, `تأمين بضاعة على النقلة ${o.code} (مُحاسب على العميل)`, [[cl(o.client), ip, 0], [g(ACC.ins_rev), 0, ip]], ex);
      if (ic) add(o.start_date, o.code, KIND.sinv, `تأمين بضاعة على النقلة ${o.code} (مستحق لشركة التأمين)`, [[g(ACC.ins_cost), ic, 0], [g(ACC.ins_pay, o.ins_company || 'غير محدد'), 0, ic]], ex); }
    if (o._periodic) {   // إيجار بفاتورة كل شهر: قيد لكل فاتورة إيجار معتمدة بتاريخها (للعميل والمورد)، وقيد للإضافات والخصومات على النقلة لو فيه
      let cT = 0, cV = 0, sT = 0;
      for (const b of o._bills) { const per = `${b.from_date} ← ${b.to_date}`;
        if (hasC && b.c_inv != null) { cT = round2(cT + b.c_total); cV = round2(cV + _bVat(b)); const late = _bVat(b) !== 0 && b.vat_at && b.vat_at !== b.date;
          add(b.date, b.code, KIND.cinv, `فاتورة إيجار للعميل عن ${per} — النقلة ${o.code}`, late ? [[cl(o.client), b.c_total, 0], [g(ACC.rev), 0, b.c_total]] : [[cl(o.client), (_vatApplies ? b.c_inv : round2(b.c_total)), 0], [g(ACC.rev), 0, b.c_total], [g(ACC.vat), 0, _bVat(b)]], { ...CC, operation: o.code, route: route(o) });
          if (late) add(b.vat_at, b.code, KIND.vat, `ضريبة القيمة المضافة على فاتورة الإيجار ${b.code} — النقلة ${o.code}`, [[cl(o.client), _bVat(b), 0], [g(ACC.vat), 0, _bVat(b)]], { ...CC, operation: o.code, route: route(o) }); }
        if (hasS && b.s_total != null) { sT = round2(sT + b.s_total); add(b.date, b.code, KIND.sinv, `مستحق المورد عن إيجار ${per} — النقلة ${o.code}`, [[g(ACC.cost), b.s_total, 0], [sp(o.supplier), 0, b.s_total]], { ...SC_, operation: o.code, route: route(o) }); } }
      if (hasC) { const ded = round2(N(o.c_short)); const rev = round2(o.client_price - cT - ded), vat = round2(_cVat - cV); add(o.start_date, o.code, KIND.cinv, `إضافات وخصومات العميل على النقلة ${o.code}`, rev + vat >= 0 ? [[cl(o.client), round2(rev + vat), 0], [g(ACC.wo), 0, rev], [g(ACC.vat), 0, vat]] : [[g(ACC.wo), -rev, 0], [cl(o.client), 0, -rev]], { ...CC, operation: o.code, route: route(o), ded: ded || null });
        if (earned(o) && rev) add(recogDate(o), o.code, KIND.recog, `اعتراف بإيراد النقلة ${o.code} — تسليم بإثبات (${o._pod})`, rev >= 0 ? [[g(ACC.wo), rev, 0], [g(ACC.rev), 0, rev]] : [[g(ACC.rev), -rev, 0], [g(ACC.wo), 0, -rev]], { ...CC, operation: o.code, route: route(o) }); }
      if (hasS) { const ded = round2(N(o.s_short)); const rest = round2(o.supplier_price - sT - ded); add(o.start_date, o.code, KIND.sinv, `إضافات وخصومات المورد على النقلة ${o.code}`, rest >= 0 ? [[g(ACC.cost), rest, 0], [sp(o.supplier), 0, rest]] : [[sp(o.supplier), -rest, 0], [g(ACC.cost), 0, -rest]], { ...SC_, operation: o.code, route: route(o), ded: ded || null }); }
      continue;
    }
    if (hasC) { const ded = round2(N(o.c_short)); let v = _cVat; let late = v !== 0 && o.c_vat_at && o.c_vat_at !== o.start_date; let total = round2(o.client_price + (late ? 0 : v) - ded);   // الضريبة المؤكدة بعد تاريخ الفاتورة بتتقيد لوحدها بتاريخ تأكيدها
      const _iv = _invOf.get(String(o.code));
      if (_iv) { v = round2(N(_iv.vat_amount)); total = round2(N(_iv.total)); late = false; }   // الفاتورة هي المرجع (قرار محمد 19 ديسمبر)
      if (late) add(o.c_vat_at, o.code, KIND.vat, `ضريبة القيمة المضافة على فاتورة النقلة ${o.code}`, [[cl(o.client), v, 0], [g(ACC.vat), 0, v]], { ...CC, operation: o.code, route: route(o) });
      // 2026-12-25 (VAT-NO-HIDDEN-ANYWHERE): لما فيه فاتورة، الفاتورة هي المرجع: الإيراد = صافي الفاتورة قبل الضريبة بالحرف.
      // قبل كده كان بيطرح الضريبة من الصافي تاني، فالقيد يطلع مش متوازن بفرق = الضريبة (ضريبة مدفونة).
      const net = _iv ? round2(N(_iv.subtotal)) : round2(o.client_price - ded);
      add(o.start_date, o.code, KIND.cinv, `فاتورة العميل عن النقلة ${o.code}`, [[cl(o.client), total, 0], [g(ACC.wo), 0, net], [g(ACC.vat), 0, late ? 0 : v]], { ...CC, operation: o.code, route: route(o), ded: ded || null });
      if (earned(o)) add(recogDate(o), o.code, KIND.recog, `اعتراف بإيراد النقلة ${o.code} — تسليم بإثبات (${o._pod})`, [[g(ACC.wo), net, 0], [g(ACC.rev), 0, net]], { ...CC, operation: o.code, route: route(o), ded: ded || null }); }
    if (hasS) { const ded = round2(N(o.s_short)); const total = round2(o.supplier_price - ded);
      if (o._settled) add(o.settled_at || o.start_date, o.code, KIND.sinv, `فاتورة المورد عن النقلة ${o.code}`, [[g(ACC.cost), total, 0], [sp(o.supplier), 0, total]], { ...SC_, operation: o.code, route: route(o), ded: ded || null });
      else add(o.start_date, o.code, KIND.shold, `فاتورة المورد عن النقلة ${o.code}`, [[g(ACC.cost), total, 0], [hold(o.supplier), 0, total]], { ...SC_, operation: o.code, route: route(o), ded: ded || null, pending: true }); }
  }
  // ---- فواتير أوامر العمل: الشاحنات التي لم تُنفَّذ بعد. الفاتورة على العميل، والإيراد مؤجل (خصم) حتى تُنفَّذ النقلة وتأخذ مكانها بفاتورتها الفعلية ----
  for (const f of R.offers) if (f.wo_inv) add(f.date, f.code, KIND.cinv, `فاتورة أمر الشغل ${f.code}: ${f.wo_left} شاحنة لم تُنفَّذ بعد`, [[cl(f.client), f.wo_inv, 0], [g(ACC.wo), 0, f.wo_inv]], { cur: f.currency, offer: f.code, route: route(f) });
  // ---- العُهد السارية: دفعة مقدمة للعميل، وعهدة تحت الحساب على المورد لحين التسوية ----
  for (const x of R.custody) {
    if (!x._on) continue; const o = ops.get(x.operation); if (!o || !o._due) continue; const a = N(x.amount);
    const cAcc = blank(o.c_rate) ? g(ACC.wait) : cl(o.client); const sAcc = blank(o.s_rate) ? g(ACC.wait) : o._spay ? sp(o.supplier) : hold(o.supplier);
    if (x.side === 'العميل والمورد') add(x.date, x.code, KIND.cust, `عهدة استلمها السائق من العميل على النقلة ${o.code}`, [[sAcc, a, 0], [cAcc, 0, a]], { operation: o.code, pending: !o._spay, cur: o.c_cur });
    else if (x.side === 'المورد فقط') add(x.date, x.code, KIND.cust, `سلفة من الشركة للمورد أو السائق على النقلة ${o.code}`, [[sAcc, a, 0], [cash(x.method), 0, a]], { operation: o.code, pending: !o._spay, cur: o.s_cur });
    else add(x.date, x.code, KIND.cust, `مبلغ استلمته الشركة مقدماً من العميل على النقلة ${o.code}`, [[cash(x.method), a, 0], [cAcc, 0, a]], { operation: o.code, cur: o.c_cur });
  }
  // ---- حركات الحسابات: تحصيل، سداد، مستحقات يدوية ----
  for (const r of R.ledger) { if (r._credit_note) continue;   // UJ-CP-6.1: الإشعار الدائن متسجل من credit_notes تحت — مفيش حساب مرتين
    if (r._void || r.merged) continue; const t = N(r.total); const more = { operation: r.operation || null, doc: r.doc_no || null, cur: r.cur };
    if (r.type === 'تحصيل من عميل') add(r.date, r.code, KIND.recv, `تحصيل من ${pname(r.party)}`, [[cash(r.method), t, 0], [cl(r.party), 0, t]], more);
    else if (r.type === 'سداد لمورد') add(r.date, r.code, KIND.pay, `سداد إلى ${pname(r.party)}`, [[sp(r.party), t, 0], [cash(r.method), 0, t]], more);
    else if (r.type === M.WHT_C) add(r.date, r.code, KIND.wht, `ضريبة خصمها العميل ${pname(r.party)} من فاتورتنا`, [[g(ACC.wht_in), t, 0], [cl(r.party), 0, t]], more);
    else if (r.type === M.WHT_S) add(r.date, r.code, KIND.wht, `ضريبة خصمناها من ${pname(r.party)}`, [[sp(r.party), t, 0], [g(ACC.wht_out), 0, t]], more);
    else if (r.type === 'فاتورة عميل') add(r.date, r.code, KIND.charge, `مستحق يدوي على ${pname(r.party)}`, [[cl(r.party), t, 0], [g(ACC.other_rev), 0, round2(t - N(r.vat))], [g(ACC.vat), 0, N(r.vat)]], more);
    else if (r.type === 'فاتورة مورد') add(r.date, r.code, KIND.charge, `مستحق يدوي لـ ${pname(r.party)}`, [[g(ACC.other_cost), t, 0], [sp(r.party), 0, t]], more);
  }
  // ---- سداد ضريبة القيمة المضافة للمصلحة ----
  for (const x of R.tax_payments || []) { if (x._void) continue; const a = N(x.amount), more = { doc: x.ref_no || null, cur: K.curOf(x.currency) };
    if (x.kind === M.TAX_WHT) add(x.date, x.code, KIND.tax, `توريد ضريبة الخصم والتحصيل عن ${x.period}`, [[g(ACC.wht_out), a, 0], [cash(x.method), 0, a]], more);
    else if (x.kind === M.TAX_SETTLE) add(x.date, x.code, KIND.tax, `تسوية الضرائب المخصومة من العملاء عن ${x.period}`, [[g(ACC.tax_settle), a, 0], [g(ACC.wht_in), 0, a]], more);
    else add(x.date, x.code, KIND.tax, `سداد ضريبة القيمة المضافة عن ${x.period}`, [[g(ACC.vat), a, 0], [cash(x.method), 0, a]], more); }
  // ---- المصروفات العامة المعتمدة ----
  // UJ-EXP-03-1 (2026-12-25): المصروف المعتمد المرتبط بنقلة لازم يطلع في الدفتر بكود النقلة زي باقي القيود،
  // وإلا حساب النقلة في الدفتر (والفلتر بكود النقلة) مايشوفوش خالص. المبلغ والحسابات زي ما هي — العلامة بس.
  for (const x of R.expenses || []) { if (x.status !== 'معتمد') continue; add(x.date, x.code, KIND.exp, `${x.category || 'مصروف'}${x.payee ? ' — ' + x.payee : ''}`, [[g(ACC.exp, x.category), N(x.amount), 0], [cash(x.method), 0, N(x.amount)]], { operation: x.operation || null }); }
  // ---- UJ-CP-6.1 (2026-12-22): إشعار دائن للعميل — مستند مرقّم، والقيد مربوط برقم الإشعار نفسه ----
  // من ح/ الإيرادات (قبل الضريبة) + من ح/ الضريبة (لو فيه) إلى ح/ العميل. الملغى مابيدخلش (البطلان مش الحذف).
  try {
    const _cns = LZ.withTable(() => D.db.prepare("SELECT code, party, currency, issue_date, subtotal, vat_amount, total, op_code FROM credit_notes WHERE COALESCE(status,'')<>'ملغاة'" + noTestSql('credit_notes')).all(), 'journal.credit_notes');   // C-LAZY-TABLES-SILENT-EMPTY
    for (const n of _cns) {
      const _cur = String(n.currency || K.BASE);
      const _lines = [[cl(n.party), 0, N(n.total)], [{ account: ACC.rev, group: ACC.rev }, N(n.subtotal), 0]];
      if (N(n.vat_amount)) _lines.push([g(ACC.vat), N(n.vat_amount), 0]);
      add(n.issue_date, n.code, KIND.cn, 'إشعار دائن ' + n.code + ' — ' + pname(n.party), _lines, { cur: _cur, party: n.party, credit_note: n.code, operation: n.op_code || null });   // SHORTAGE-CREDIT-NOTE: الإشعار المربوط بنقلة بيطلع بكودها في الدفتر (زي المصروف المعتمد) عشان حساب النقلة يشوفه
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:236' }); noteMissingLedger('credit_notes', e); }
  // ---- أرباح الشركاء: اعتماد التوزيع (حقوق ملكية ← التزام) وصرف السحب (التزام ← نقدية) ----
  // القيود نفسها بتتولد في partners.distributionEntries() — نفس المصدر اللي شاشة الخزنة بتقرا منه، فمفيش رقمين متضاربين
  try { for (const e of require('./partners').distributionEntries()) out.push(Object.assign({}, e, { partner_entry: true })); } catch (e) { console.error('journal partner distributions: ' + (e && e.message)); }
  // UJ-INSTALL-LEDGER (قرار محمد ٢٢ ديسمبر — الخيار ب): الافتراضي invoice_on_contract = فاتورة واحدة بالإجمالي وقت
  // التعاقد + قيد لكل سداد. الإعداد install_ledger_mode للطوارئ بس (off يوقف القيود، والأوضاع التانية بدائل).
  try {
    const _mode = installModeOf();
    if (['on_pay', 'invoice_on_contract', 'on_due_and_pay'].includes(_mode)) {
      // FND-02: بيانات التيست برّه الدفتر — بمفتاح db.js الوحيد TEST_FILTER_SQL (is_test بيتخزن '1.0')
      // 2026-12-25: مسار واحد للفلتر (noTestSql المحصّنة) بدل نسختين — نفس السلوك ومفيش نسخة بتفك الفلتر
      const _nt = (tb, a) => noTestSql(tb, a);
      const _plans = LZ.withTable(() => D.db.prepare("SELECT * FROM debt_plans WHERE status<>'ملغي'" + _nt('debt_plans')).all().map((pl) => Object.assign({}, pl, {
        installments: D.db.prepare('SELECT seq, due_date, amount, paid_amount, paid_at FROM debt_installments WHERE plan=?' + _nt('debt_installments') + ' ORDER BY seq').all(pl.code) })), 'journal.debt_plans');   // C-LAZY-TABLES-SILENT-EMPTY
      let _invs = [];
      if (_mode === 'invoice_on_contract') { try { _invs = D.db.prepare("SELECT contract_ref, plan, party, kind, total, currency, issued_at, reason FROM debt_invoices WHERE status='صادرة'" + _nt('debt_invoices') + " ORDER BY id ASC").all(); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'journal.js:251' }); _invs = []; } }
      for (const e of installmentEntries(_plans, _mode, { pname, invoices: _invs })) out.push(e);
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'journal.js:254' }); noteMissingLedger('debt_plans', e); }
  // قيود اليومية اليدوية (gl.js): بتتضاف للعرض بس — كل قيد مشتق فوق زي ما هو بالحرف
  try { for (const e of require('./gl').entries({ showTest: opts && opts.showTest })) out.push(e); } catch (e) { console.error('gl.entries', e.message); }
  out.sort((a, b) => (a.date || '').localeCompare(b.date || '') || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || String(a.ref).localeCompare(String(b.ref)));
  out.forEach((e, i) => { e.no = i + 1; });
  out.vat_violations = viol;   // VAT-NO-HIDDEN-ANYWHERE: أي مخالفة ضريبة/توازن بتترجع مكشوفة، مش متسترة
  if (opts && opts.strict && viol.length) {
    const e = new Error('الدفتر فيه ' + viol.length + ' قيد بضريبة مخفية أو مش متوازن: ' + viol.map((v) => v.ref + ' — ' + v.violations.map((x) => x.msg).join(' · ')).join(' | '));
    e.code = 'VAT_HIDDEN'; e.violations = viol; throw e;
  }
  return out;
}

function list(url, opts) {
  const sv = (k) => String(url.searchParams.get(k) || '').trim(); const from = sv('from'), to = sv('to'), party = sv('party'), q = sv('q'); const limit = Math.min(5000, Math.max(1, +sv('limit') || 1500));
  const all = build(opts); const curs = [...new Set([K.BASE, ...all.map(e => e.cur)])]; const cur = curs.includes(sv('cur')) ? sv('cur') : K.BASE;
  let rows = all.filter(e => e.cur === cur);
  if (from) rows = rows.filter(e => e.date >= from); if (to) rows = rows.filter(e => e.date <= to);
  if (party) rows = rows.filter(e => e.lines.some(l => l.party === party));
  if (q) rows = rows.filter(e => [e.ref, e.kind, e.text, e.operation || '', ...e.lines.map(l => l.account)].some(s => String(s).includes(q)));
  const acc = new Map(); let debit = 0, credit = 0;
  for (const e of rows) for (const l of e.lines) { debit = round2(debit + l.debit); credit = round2(credit + l.credit); const a = acc.get(l.account) || acc.set(l.account, { account: l.account, group: l.group, party: l.party || null, debit: 0, credit: 0 }).get(l.account); a.debit = round2(a.debit + l.debit); a.credit = round2(a.credit + l.credit); }
  const accounts = [...acc.values()].map(a => Object.assign(a, { balance: round2(a.debit - a.credit) })).sort((a, b) => a.group.localeCompare(b.group, 'ar') || a.account.localeCompare(b.account, 'ar'));
  const groups = new Map(); for (const a of accounts) { const x = groups.get(a.group) || groups.set(a.group, { group: a.group, debit: 0, credit: 0 }).get(a.group); x.debit = round2(x.debit + a.debit); x.credit = round2(x.credit + a.credit); }
  const total = rows.length; rows = rows.slice().reverse().slice(0, limit);   // الأحدث أولاً
  return { currency: cur, currencies: curs, from: from || null, to: to || null, total, shown: rows.length, vat_violations: (all.vat_violations || []).length, entries: rows, totals: { debit, credit, balanced: debit === credit }, accounts, groups: [...groups.values()].map(x => Object.assign(x, { balance: round2(x.debit - x.credit) })), kinds: ORDER };
}

// UJ-LEDGER-TB (2026-12-22): ميزان المراجعة — كل حساب ومدينه ودائنه ورصيده، والفرق بيترجع مكشوف مش مخبي.
function trialBalance(url, opts) {
  const sv = (k) => String(url.searchParams.get(k) || '').trim();
  const from = sv('from'), to = sv('to');
  const all = build(opts);
  const curs = [...new Set([K.BASE, ...all.map((e) => e.cur)])]; const cur = curs.includes(sv('cur')) ? sv('cur') : K.BASE;
  let rows = all.filter((e) => e.cur === cur);
  if (from) rows = rows.filter((e) => e.date >= from);
  if (to) rows = rows.filter((e) => e.date <= to);
  const acc = new Map(); let debit = 0, credit = 0;
  for (const e of rows) for (const l of e.lines) {
    debit = round2(debit + N(l.debit)); credit = round2(credit + N(l.credit));
    const a = acc.get(l.account) || { account: l.account, group: l.group || null, debit: 0, credit: 0 };
    a.debit = round2(a.debit + N(l.debit)); a.credit = round2(a.credit + N(l.credit)); acc.set(l.account, a);
  }
  const list = [...acc.values()].map((a) => ({ account: a.account, group: a.group, debit: a.debit, credit: a.credit, balance: round2(a.debit - a.credit) }))
    .sort((x, y) => String(x.account).localeCompare(String(y.account)));
  const diff = round2(debit - credit);
  return { cur, from: from || null, to: to || null, rows: list, count: list.length, entries: rows.length, total_debit: debit, total_credit: credit, balanced: Math.abs(diff) < 0.01, diff };
}
async function route({ res, url, p, method, u, send, forbid }) {
  if (p[0] === 'ledger' && p[1] === 'trial-balance' && method === 'GET') {
    if (!M.FINANCE.includes(u.role) && u.role !== 'reviewer') throw forbid('ميزان المراجعة للإدارة والحسابات فقط');
    return send(res, 200, trialBalance(url, { showTest: u.role === 'admin' && url.searchParams.get('show_test') === '1' })), true;
  }
  if (p[0] !== 'journal') return false;
  if (!M.FINANCE.includes(u.role) && u.role !== 'reviewer') throw forbid('دفتر اليومية للإدارة والحسابات فقط');
  require('./fintestkey').requireActive(forbid);   // بند 433: على بيئة التيست بس، محتاج مفتاح مؤقت (ساعة) مفعّل
  if (method === 'GET' && !p[1]) return send(res, 200, list(url, { showTest: u.role === 'admin' && (url.searchParams.get('show_test') === '1' || (url.searchParams.get('show_test') == null && (() => { try { const _un2 = String(u.username || '').toLowerCase(); const r2 = D.db.prepare('SELECT on_ FROM demo_pref WHERE username=?').get(_un2); return !!(r2 ? r2.on_ : ['elhadidi', 'admin'].includes(_un2)); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'journal.js:310' }); return false; } })())) })), true;
  return false;
}
module.exports = { route, build, list, ACC, KIND , installmentEntries, trialBalance, installModeOf, noTestSql, missingLedger: () => _missingLedger.slice() };
