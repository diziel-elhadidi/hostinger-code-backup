'use strict';
// credit-gate.js (2026-12-10) — فحص حد الائتمان قبل قبول طلب (البند ٣)
// قيمة الطلب = سعر الشاحنة الواحدة (من offer-cost.pricePerTruck) × عدد الشاحنات — بيغطي التسعير بالطن والمقطوع
const D = require('./db');
const K = require('./compute');
let OC = null; try { OC = require('./offer-cost'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:6' }); OC = null; }   // اختياري: لو الملف غير موجود، التقدير يرجع لسعر العرض
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
// قرار محمد 2026-12-16: حد الائتمان صفر = ممنوع البيع بالأجل. الحد بيترفع بعد التوثيق والتقييم.
// الكاش/الدفع عند التسليم ليس بيعًا بالأجل فلا يُقفل بالسقف (نفس قاعدة invoices.js EX-105).
// TERMS-ONE-LIST (٣١ ديسمبر ٢٠٢٦): التصنيف من payterms.classify — قايمة واحدة لكل النظام.
//   قبل كده كانت هنا قايمة وفي invoices.js قايمة تانية، و«immediate» كانت كاش هنا وغير معروفة هناك.
//   المجهول بيفضل «آجل» هنا: فشل مغلق، مايفتحش آجل بالغلط.
const PT = require('./payterms');
// ٣١ ديسمبر ٢٠٢٦ (انحدار credit-gate · p5_rebuilt): المجهول بيرجع 'unknown' زي ما هو.
//   البوابة بتحسب الائتمان على 'credit' بس (شوف evaluate: 'unknown' و'cash' برّه حد العميل)،
//   فتحويله لـ'credit' هنا كان بيقفل طلبات من غير شرط دفع على عميل حده صفر —
//   وده عكس قرار محمد ٣٠ ديسمبر (312477061): غير المحدد = كاش وبيعدّي.
function termsClass(v) {
  // ٣١ ديسمبر ٢٠٢٦ (قرار main): المجهول = **كاش**. الأجل المعروف بس هو آجل (ALIASES)،
  // و«آجل ٣٠ يوم» بقت معروفة في payterms فبتتصنّف credit. مفيش نص بيتحوّل آجل بالتخمين.
  const c = PT.classify(v);
  return c === 'unknown' ? 'cash' : c;
}
const r2 = (v) => Math.round(v * 100) / 100;

// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — بيلغي أمر ٠٤٦ في النقطة دي): البوابة **شغالة** على قبول العرض (والفاتورة كمان).
//   الحد صفر ⇒ الآجل مرفوض والكاش بيعدي · فوق الحد ⇒ منع · داخل الحد ⇒ عدّي.
//   (٠٤٦ كان «مفيش ائتمان عملاء… قبول العرض مايتقفلش بسبب أقساط» — محمد لغاه هنا بنص «قرار ٨:٢٩ أحدث»).
//   evaluate() هو الحساب الوحيد؛ الدالة دي بس بتوصّله بالعرض وبتقول ممنوع ولا لأ حسب وضع البوابة.
//   mode() = block افتراضيًا؛ warn بيسجّل ويعدّي؛ off بيطفي البوابة (للتشغيل التدريجي).
// ============================================================================
// ٢٨ ديسمبر ٢٠٢٦ — الآجل بقى **موافقة تأخير مستحقات** (creditapproval.js)، مش حد ائتمان من ديزل.
//   مصدر القرار: محمد `289691877` (عبر main ٧:١٣م): «ديزل مابتديش آجل خالص. العميل الآجل لازم حد
//   يغطيه: المورد أو الوكيل أو شركة تقسيط… مفيش غطاء ⇒ كاش»، وmain ٧:٢١م: الترتيب (١) credit-gate.
//   • عرض بشروط كاش/عند التسليم ⇒ زي ما هو (مفيش ائتمان أصلًا).
//   • عرض بشروط آجل ⇒ لازم سجل موافقة **مفتوح** على الطلب نفسه. مفيش ⇒ منع (كاش).
//   • السجل موجود ⇒ التاريخ والمبلغ بيتفحصوا بـallowsTrip: بعد الاستحقاق أو فوق المبلغ المعتمد ⇒ منع.
//   • حد العميل (credit_limit) مابقاش بوابة الآجل — بيتحسب ويتعرض للمعلومة بس (limit/open/after).
//   • شروط السداد غير محددة (pay_terms فاضي) ⇒ مسار الحد القديم زي ما هو لحد ما محمد يحددها.
// ============================================================================
let CA = null; try { CA = require('./creditapproval'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:41' }); CA = null; }
let _caReady = false;
function approvalRec(offerCode) {
  if (!CA) return { ok: false, code: 'CREDIT_APPROVAL_UNAVAILABLE', message: 'موديول موافقة الآجل مش محمّل' };
  try { if (!_caReady) { CA.ensure(D.db); _caReady = true; } }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:46' }); _caReady = false; return { ok: false, code: 'CREDIT_APPROVAL_UNAVAILABLE', message: 'تهيئة جدول موافقة الآجل فشلت: ' + String((e && e.message) || e).slice(0, 160) }; }
  try { return { ok: true, rec: CA.activeFor(D.db, offerCode) }; }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:48' }); return { ok: false, code: 'CREDIT_APPROVAL_UNAVAILABLE', message: 'قراءة موافقة الآجل فشلت: ' + String((e && e.message) || e).slice(0, 160) }; }
}
// القرار على عرض آجل. md = وضع البوابة (block/warn/off) — في warn بنسجّل ونعدّي، زي مسار الحد.
function approvalGate(o, md) {
  const a = approvalRec(o && o.code);
  if (!a.ok) return { ok: false, blocked: false, over: false, code: a.code, message: a.message };
  const amount = orderValue(o);
  const blocked = md === 'block';
  if (!a.rec) {
    return { ok: false, blocked, over: false, code: blocked ? 'CREDIT_NO_APPROVAL' : 'CREDIT_NO_APPROVAL_WARN', approval: null, amount: amount,
      msg: 'مفيش موافقة تأخير على الطلب ' + String((o && o.code) || '') + ' — الآجل مش حد من ديزل: الأطراف اللي مستحقاتها بتتأخر لازم توافق. يبقى كاش.' };
  }
  const chk = CA.allowsTrip(a.rec, o.date, amount);
  if (!chk.ok) {
    const code = chk.why === 'PAST_DUE' ? 'CREDIT_APPROVAL_PAST_DUE' : chk.why === 'OVER_AMOUNT' ? 'CREDIT_APPROVAL_OVER_AMOUNT' : 'CREDIT_APPROVAL_' + String(chk.why || 'NO');
    const msg = chk.why === 'PAST_DUE'
      ? 'موافقة الآجل على الطلب ' + String(o.code) + ' استحقت في ' + String(chk.due) + ' والنقلة بتاريخ ' + String(chk.date) + ' — محتاجة تمديد بإصدار جديد. يبقى كاش.'
      : chk.why === 'OVER_AMOUNT'
        ? 'مبلغ النقلة ' + String(chk.amount) + ' أكبر من مبلغ الآجل المعتمد ' + String(chk.cap) + ' على الطلب ' + String(o.code) + ' — محتاجة موافقة بمبلغ أكبر. يبقى كاش.'
        : 'موافقة الآجل على الطلب ' + String(o.code) + ' مش مكفية (' + String(chk.why) + ') — يبقى كاش.';
    return { ok: false, blocked, over: false, code: blocked ? code : code + '_WARN', approval: { id: a.rec.id, due: chk.due || null }, amount: amount, msg: msg };
  }
  return { ok: true, blocked: false, over: false, code: 'OK', amount: amount,
    approval: { id: a.rec.id, due: chk.due || null, client_days: a.rec.client_days, credit_amount: a.rec.credit_amount },
    msg: 'الطلب ' + String(o.code) + ' عليه موافقة آجل مفتوحة (استحقاق ' + String(chk.due || '—') + ') — الآجل متاح.' };
}

function check(offerCode) {
  // ٢٦ ديسمبر ٢٠٢٦ (قرار main): البوابة مطفية = تخطي مسجّل، مش ممنوع ومش صامت.
  //   التعطيل مصدره الوحيد الإعداد credit_gate_off (شاشة الإعدادات، owner/admin) وsetGateOff بيسجله.
  //   كل تخطي بيتكتب في التدقيق بـskipAudit — نفس شكل تجاوزات بوابات الصرف التانية (مين · امتى · العميل · المبلغ · السبب).
  if (mode() === 'off') {
    let _o = null;
    try { _o = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(offerCode || '')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:81' }); _o = null; }
    skipAudit({ operation: 'offer_accept', client: _o && _o.client, amount: _o ? orderValue(_o) : null, reason: 'credit_gate_off=on من إعدادات النظام', source: 'credit-gate.check' });
    return { ok: true, blocked: false, over: false, mode: 'off', gate_off: true, skipped: true, code: 'CREDIT_GATE_OFF' };
  }
  let o = null;
  try { o = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(offerCode || '')); }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:87' }); return { ok: false, blocked: false, over: false, code: 'CREDIT_GATE_UNAVAILABLE', message: 'قراءة العرض فشلت فمش قادرين نحسب حد الائتمان: ' + String((e && e.message) || e).slice(0, 160) }; }
  if (!o) return { ok: false, blocked: false, over: false, code: 'OFFER_NOT_FOUND', message: 'العرض ' + String(offerCode || '') + ' غير موجود' };
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٩:٣٤م، سياسة محمد: «كاش الأول، والآجل بموافقة أو حد»):
  // عرض مكتوبش فيه شروط سداد = **كاش** — مايتحسبش آجل ولا بيتقفل بحد ائتمان.
  const _tc = termsClass(o.pay_terms);
  const ev = evaluate(o.client, orderValue(o), { payTerms: _tc === 'credit' ? o.pay_terms : 'كاش' });
  if (!ev) return { ok: false, blocked: false, over: false, code: 'CREDIT_UNKNOWN_CLIENT', client: o.client, message: 'العميل ' + String(o.client || '') + ' مش موجود في الحسابات — مش قادرين نحسب حده' };
  const md = mode();
  // عرض بشروط آجل ⇒ **موافقة تأخير أو حد**: الموافقة بتفتح اللي الحد قافله، والحد بيفضل بوابة زي ما كان.
  //   مصدر القرار: main ٩:٣٤م «الآجل بموافقة أو حد» — والقرار ده **متنازع** مع نص محمد `289691877`
  //   («ديزل مابتديش آجل خالص… مفيش غطاء ⇒ كاش») وطالب توضيح من main. لحد ما يتحدد، الشكل المطبّق
  //   **ما بيرجعش حاجة للورا**: كل عرض بيعدّي النهارده بحد ائتمان لسه بيعدّي، والموافقة بتزوّد قدرة الفتح بس.
  if (_tc === 'credit') {
    const ap = approvalGate(o, md);
    const over = ev.over === true, limitBlocked = over && md === 'block';
    if (ap.ok) return Object.assign({}, ev, ap, { mode: md, over: false, limit_over: over, terms: 'credit' });
    if (!limitBlocked) return Object.assign({}, ev, { mode: md, over, blocked: false, ok: true, terms: 'credit',
      code: over ? 'CREDIT_OVER_WARN' : 'OK', approval_reason: ap.code, approval_msg: ap.msg });
    return Object.assign({}, ev, { mode: md, over, blocked: true, ok: false, terms: 'credit',
      code: 'CREDIT_OVER_LIMIT', approval_reason: ap.code, approval_msg: ap.msg });
  }
  const over = !!ev.over, blocked = over && md === 'block';
  return Object.assign({}, ev, { ok: !blocked, blocked, over, mode: md,
    code: blocked ? 'CREDIT_OVER_LIMIT' : over ? 'CREDIT_OVER_WARN' : 'OK' });
}

// قرار main ٢٢ ديسمبر ٢٠٢٦: الالتزام الائتماني بيعدّ كل النقلات غير الملغاة، معتمدة أو لأ.
// السبب: compute.js:408 بيصفّر cinv/sinv لحد الموافقة الإدارية، فالنقلة اللي اتلتزم بيها فعلًا
// مش بتظهر في balance — وسقف ائتمان مش بيعدّ الالتزام = سقف مش موجود.
// مش بنعدّ العرض اللي ليه wo_quote لأنه أصلا محسوب في open_wo_value.
function holdValue(R, clientCode) {
  let s = 0;
  const wq = new Set();
  for (const f of (R.offers || [])) if (N(f.wo_quote) > 0) wq.add(f.code);
  for (const o of (R.operations || [])) {
    if (String(o.client || '') !== String(clientCode)) continue;
    if (require('./statuskeys').isCanceled(o.status)) continue;
    if (o._due) continue;
    if (wq.has(o.offer)) continue;
    const v = N(o.c_rate || o.client_price); if (v > 0) s += v;
  }
  return r2(s);
}

// ---- حساب قيمة الالتزام من صف عرض (جديد أو موجود) بنفس قواعد pricePerTruck ----
function orderValue(o) {
  if (!o) return 0;
  let p = N(o.price), up = N(o.unit_price), tons = N(o.tons), trucks = N(o.trucks_needed) > 0 ? N(o.trucks_needed) : 1;
  // ٢٥ ديسمبر ٢٠٢٦: عرض من غير price (سعره في c_rate/client_price زي صفوف كتير) كان بيتحسب **صفر**،
  // فالبوابة كانت تشوف الطلب بقيمة ٠ وتعدّيه. القيمة دلوقتي من price، وإلا c_rate/client_price.
  if (!(p > 0)) p = N(o.c_rate != null ? o.c_rate : o.client_price);
  let per = p;
  if (up > 0 && require('./statuskeys').isTonUnit(o.unit) && tons > 0) per = r2(up * (tons / trucks));
  return r2(N(per) * trucks);
}
// قيمة نقلة: نولون العميل لو موجود، وإلا سعر شاحنة العرض
function tripValue(op, offerRow) {
  const c = N(op && (op.c_rate || op.client_price));
  const v = c > 0 ? c : (offerRow ? r2(N(offerRow.price) * (N(offerRow.trucks_needed) > 0 ? N(offerRow.trucks_needed) : 1)) : 0);
  let wq = 0;
  try { const cc = K.computeAll(); const R = cc.R || cc; const fo = (R.offers || []).find((x) => x.code === (offerRow && offerRow.code)); if (fo) wq = N(fo.wo_quote); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:147' });}
  return r2(Math.max(0, v - wq));   // العرض المقبول محسوب أصلاً في open_wo_value — منحسبش قيمته مرتين
}
// الإعداد credit_balance_from_receipts: off افتراضي — الرصيد الدائن من الإيصالات قاعدة جديدة،
// ومش بتشتغل غير لما محمد يوافق عليها (2026-12-23).
function prepaidOn() {
  try {
    const D = require('./db'); const s = D.getSettings() || {};
    // PREPAID-CREDIT-ON (قرار محمد ١ يناير ٢٠٢٧): البوابة بقت مفعّلة افتراضيًا.
    //   كانت 'off' لحد موافقة محمد؛ الموافقة جت. القراءة من ledger (COLLECTED-TWO-SOURCES).
    //   الإعداد لسه بيقدر يقفلها: credit_balance_from_receipts='off'.
    const v = String(s.credit_balance_from_receipts == null ? 'on' : s.credit_balance_from_receipts).trim().toLowerCase();
    return v === 'on' || v === 'true' || v === '1' || v === 'yes';
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:157' }); return false; }
}

// إجمالي الدفعات المقدمة المعتمدة (إيصالات بلا نقلة) — قراءة فقط من payment_receipts
// COLLECTED-TWO-SOURCES (قرار محمد ٢١١ · ٢ يناير ٢٠٢٧): مصدر واحد للمتحصل = **ledger**.
//   كانت بتقرا payment_receipts، وبوابة التحميل (paygate.paidFor) بتقرا ledger ⇒ نفس الفلوس
//   بتتحسب في بوابة ومش بتتحسب في التانية. الاعتماد (paymentreceipts.approve) بيكتب صف ledger
//   بنوع «تحصيل من عميل» وحالة «معتمد» — يعني التحصيل بيتحسب **بعد الاعتماد بس**، مش من أول التسجيل.
function prepaidOf(clientCode) {
  try {
    const D = require('./db');
    const { ST } = require('./statuses');   // نفس مصدر paygate (GATES-KEYED-ON-FREE-TEXT)
    const SK = require('./statuskeys');
    const code = String(clientCode || '');
    let rows = [];
    try {
      rows = D.db.prepare("SELECT net, currency, type, review, void, operation FROM ledger WHERE party=?").all(code);
    } catch (e) {
      // لو جدول ledger مش مقروء: منرجعش صفر بصمت — بنرمي للمنادي (البوابة تفشل مقفولة)
      require('./gatefail').throwGate('credit-gate.prepaidOf', e, { client: code });
    }
    let s = 0;
    for (const r of rows) {
      if (String(r.type || '') !== String(ST.LEDGER_CLIENT_COLLECT)) continue;
      if (String(r.void || '').trim() === String(ST.YES)) continue;
      if (SK.resolveStatusKey(r.review).key !== 'approved') continue;
      if (String(r.operation || '').trim() !== '') continue;   // مربوط بنقلة ⇒ مش رصيد دائن
      s += Number(r.net) || 0;
    }
    return r2(s);
  } catch (e) { return 0; }
}

// تقييم عام: بيرجّع الأرقام والرسالة، ومش بيرمي
function evaluate(clientCode, value, opts) {
  let R;
  try { const c = K.computeAll(); R = c.R || c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:172' }); return null; }
  let p = (R.parties || []).find((x) => x.code === clientCode);
  // ٢٥ ديسمبر ٢٠٢٦: الجدارة الائتمانية بيتقرا من صف الطرف نفسه لو الطرف مش داخل في المحسوب
  // (الطرف اللي لسه مالوش فواتير/التزامات مش بيظهر في R.parties — فالبوابة كانت بتشوف null
  // وتعتبره «مفيش حد» وتعدّي كل حاجة). القاعدة المالية ما اتغيّرتش: نفس الحقل ونفس المقارنة.
  if (!p) {
    try {
      // DEF-064 (٣١ ديسمبر ٢٠٢٦): credit_status وbalance مش أعمدة في parties (محسوبين) ⇒ الاستعلام كان
      // بيرمي SQL error ⇒ catch يرجّع null ⇒ البوابة تعدّي الطلب بصمت. بقى بيقرا الأعمدة الحقيقية
      // والرصيد من الكشف المحسوب.
      const r = D.db.prepare('SELECT code, name, credit_limit, credit_days FROM parties WHERE code=?').get(String(clientCode || ''));
      if (!r) return null;
      let _bal = 0, _cst = null;
      try { const _st = K.statement(String(clientCode), null); if (_st && _st.party) { _bal = N(_st.party.balance); _cst = _st.party.credit_status || null; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:185' }); _bal = 0; _cst = null; }
      p = { code: r.code, name: r.name, credit_limit: r.credit_limit, credit_days: r.credit_days, credit_status: _cst, balance: _bal, open_wo_value: 0 };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:187' }); return null; }
  }
  const limit = N(p.credit_limit);
  const open = r2(N(p.balance) + N(p.open_wo_value) + holdValue(R, clientCode));
  const order = r2(N(value));
  const after = r2(open + order);
  const terms = termsClass(opts && opts.payTerms);
  // CREDIT-ALLOWED-ADMIN-GATE (قرار محمد ٢ يناير ٢٠٢٧: «اقفل بند الأجل، يفتح بصلاحية من الأدمن»):
  //   قبل كده مسار «موافقة تأخير المستحقات» كان بيعدّي **حتى مع حد ائتماني صفر** ⇒ الحد مش بيمنع الآجل فعلًا.
  //   دلوقتي أي آجل لعميل مش مفعّل له `credit_allowed` بيترفض هنا — قبل مسار الموافقة، فمفيش استثناء يعدّي.
  if (terms === 'credit') {
    let _ca = false;
    try { _ca = require('./creditallowed').isAllowed(clientCode); } catch (e) { _ca = false; }   // فشل القراءة = مقفول
    if (!_ca) {
      return { ok: false, blocked: true, over: false, warn: false, info: false, limit, open, order, after, terms: 'credit',
        credit: 0, code: 'CREDIT_NOT_ALLOWED', client: clientCode, client_name: p.name || clientCode,
        message: 'الآجل مقفول للعميل ' + (p.name || clientCode) + ' — مفيش صلاحية آجل مفعّلة. الأدمن بس هو اللي يفعّلها من شاشة العميل.',
        status: p.credit_status || null };
    }
  }
  // قرار محمد ٢٥ ديسمبر ٨:٢٩م: الكاش/عند التسليم دايمًا يعدّي — مفيش مخاطرة آجل، فمنقراش حد العميل خالص.
  // ٣٠ ديسمبر ٢٠٢٦ (محمد: «الكاش الأول» + «افتراضي صفر ائتمان» — عبر main): شرط الدفع **غير المحدد = كاش**.
  //   البوابة الائتمانية على الآجل بس: 'unknown' و'cash' مابيقراوش حد العميل خالص،
  //   فوجود صف حد ائتماني مابقاش شرط لتسعير كاش (CREDIT-GATE-BLOCKS-CASH-SALE).
  if (terms !== 'credit') {
    return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: false, terms,
      msg: 'العميل ' + (p.name || clientCode) + ' بيدفع ' + String((opts && opts.payTerms) || '') + ' — لا يوجد ائتمان على هذا الطلب.', status: p.credit_status || null };
  }
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — عبر main): الائتمان الافتراضي صفر لكل عميل.
  // عميل ائتمانه صفر ⇒ مفيش أي حاجة: لا تحذير ولا وقف ولا سطر تدقيق (حتى لو بيدفع آجل).
  // عميل آجل بأيام متفق عليها ⇒ معلومة بس (credit_info): مش تحذير ومش وقف.
  const _days = N(p.credit_days);
  if (_days > 0 && limit > 0) return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: after > limit, warn: false, info: true, terms, credit_days: _days,
    msg: 'العميل ' + (p.name || clientCode) + ' له آجل متفق عليه ' + _days + ' يوم — الالتزام الحالي ' + after.toLocaleString('en-US') + ' على حد ' + limit.toLocaleString('en-US') + '.', status: p.credit_status || null };
  // بيع كاش/عند التسليم: لا ائتمان، والسقف لا يمنعه
  // الحد > 0: اسمح حتى الحد. الحد = 0 (أو غير مسجل): ممنوع أي بيع بالأجل،
  // إلا اللي مغطّى برصيد دائن فعلي (دفعة مقدمة معتمدة) — الفلوس اللي دفعها العميل مش ائتمان.
  // الدفعة المقدمة: إيصالات دفع معتمدة **غير مرتبطة بنقلة** = فلوس عندنا للعميل.
  // الإيصال المرتبط بنقلة بيقلّل مستحق النقلة نفسها (مش رصيد دائن)، فمفيش ازدواج.
  // 2026-12-23 (قرار محمد 231598169): الرصيد الدائن **ممنوع على الأفراد نهائيًا**.
  // الفحص على نوع الطرف (type/tax_class) مش على نص حر: «فرد» ⇒ مفيش رصيد دائن مهما كان الإعداد.
  // GATES-KEYED-ON-FREE-TEXT: نوع الطرف من دالة واحدة (gates.isIndividualParty) مش بنص حر.
  const indiv = require('./gates').isIndividualParty(p);
  const credit = r2(Math.max(0, (prepaidOn() && !indiv) ? prepaidOf(clientCode) : 0));
  // PREPAID-OFFSET-WITH-LIMIT (قرار محمد ٢١١ · ٢ يناير ٢٠٢٧): الرصيد المقدم **بيتخصم** كمان لما يكون
  //   فيه حد ائتماني. قبل كده كان بيتخصم بس في حالة الحد = صفر، فأي عميل ليه حد كان الرصيد الدائن
  //   بتاعه متجاهَل تمامًا (٥٬٠٠٠ مدفوعة مقدّم ما كانوش بيقللوا الالتزام على حد ٥٬٠٠٠).
  const over = limit > 0 ? r2(after - credit) > limit : (order - credit) > 0.009;
  if (indiv && prepaidOn() && prepaidOf(clientCode) > 0 && limit <= 0) {
    // CREDIT-GATE-INDIV-PREPAD-OK-OVER-TRUE (١ يناير ٢٠٢٧، main): البوابة كانت بترجّع ok:true مع over:true
    //   للفرد اللي دفع مقدمًا — فكل مستدعي بيقرا `over` (زي أوامر الشغل والكاش) كان بيقفله غلط.
    //   `over` بقى معناه «مش مغطّى»: false لما المدفوع مقدمًا يغطي قيمة الطلب. سياسته زي ما هي
    //   (مفيش رصيد دائن للأفراد — credit صفر)، بس القرار اللي بيقروه المستدعين بقى صحيح.
    const _pre = r2(prepaidOf(clientCode));
    const _covered = (order - _pre) <= 0.009;
    return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: !_covered, terms, credit: 0,
      prepaid: _pre, covered_by_prepaid: _covered,
      msg: 'العميل ' + (p.name || clientCode) + ' فرد — رصيد دائن مش متاح للأفراد. الدفع قبل النقلة، والإيصال بيتخصم من مستحق النقلة اللي دفع عشانها بس.', status: p.credit_status || null };
  }
  if (limit <= 0 && !over) return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over, terms, credit, msg: 'العميل ' + (p.name || clientCode) + ' دافع مقدّم ' + credit.toLocaleString('en-US') + ' — الطلب مغطّى بالرصيد الدائن.', status: p.credit_status || null };
  const msg = limit > 0
    ? 'العميل ' + (p.name || clientCode) + ' بعده سيصبح هذا الالتزام عليه ' + after.toLocaleString('en-US') + ' على حد ائتمان ' + limit.toLocaleString('en-US') + ' (×' + (Math.round(after / limit * 100) / 100) + ').'
    : (p.credit_limit == null || String(p.credit_limit).trim() === '')
      ? 'مفيش حد ائتماني متسجل للعميل ' + (p.name || clientCode) + ' — البيع بالأجل ممنوع لحد ما يتسجل حد. الحد: غير محدد · المستحق الحالي ' + open.toLocaleString('en-US') + ' · قيمة العرض ' + order.toLocaleString('en-US') + ' · الإجمالي بعدها ' + after.toLocaleString('en-US') + ' · الشروط ' + String((opts && opts.payTerms) || '—') + ' · الأيام ' + String(N(p.credit_days) || 0) + '.'
      : 'العميل ' + (p.name || clientCode) + ' حده صفر — مفيش آجل. الحد: 0 · المستحق الحالي ' + open.toLocaleString('en-US') + ' · قيمة العرض ' + order.toLocaleString('en-US') + ' · الإجمالي بعدها ' + after.toLocaleString('en-US') + ' · الشروط ' + String((opts && opts.payTerms) || '—') + ' · الأيام ' + String(N(p.credit_days) || 0) + '.';
  // ٢٥ ديسمبر ٢٠٢٦ ١٠:٤٩م (قرار محمد: «القرار دلوقتي منع مش تحذير»): حد صفر أو غير مسجل = منع بكودين مختلفين.
  // الكاش/عند التسليم خرجوا فوق قبل النقطة دي — يعني المنع هنا على الآجل بس.
  {
    const _unset = (p.credit_limit == null || String(p.credit_limit).trim() === '');
    if (limit <= 0) {
      return { ok: false, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: true, warn: false, info: false, terms, credit,
        code: _unset ? 'CREDIT_LIMIT_UNSET' : 'CREDIT_LIMIT_ZERO', msg, status: p.credit_status || null };
    }
  }
  // warn في أول التزام على العميل (مفيش التزام سابق) — ومبيتوقفش أبدًا في وضع warn.
  const first = r2(open) === 0;
  return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over, warn: first, info: false, first, msg, terms, status: p.credit_status || null };
}

// وضع البوابة: block (افتراضي — قرار محمد ٢٥ ديسمبر ٢٠٢٦ ٥:١٢ م «منع فوق الحد») يوقف العملية،
// warn يسجل تنبيهًا فقط ويترك العملية تمر، off يقفل البوابة. القيمة الغلط = الافتراضي (منع).
const GATE_FLAG = 'credit_gate_off';
const GATE_TRUE = ['on', 'true', '1', 'yes', 'نعم', 'مفعل'];
function gateOff() {
  try {
    const s = D.getSettings() || {};
    const v = String(s[GATE_FLAG] == null ? 'off' : s[GATE_FLAG]).trim().toLowerCase();
    return GATE_TRUE.includes(v);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.js:252' }); return false; }   // قاعدة مش مقروءة = البوابة شغالة، مش مطفية بالغلط
}
// سطر تدقيق لكل تخطي — مين وامتى والنقلة والمبلغ والسبب
function skipAudit(o) {
  const x = o || {};
  try {
    D.audit(String(x.user || x.by || 'system').slice(0, 80), 'credit_gate_skip', x.operation ? 'operations' : 'parties',
      String(x.client || x.operation || ''), {
        at: new Date().toISOString(),
        operation: x.operation || null,
        client: x.client || null,
        amount: Number.isFinite(+x.amount) ? +x.amount : null,
        reason: String(x.reason || 'credit_gate_off=on من إعدادات النظام').slice(0, 300),
        source: x.source || 'credit-gate.check',
      });
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'credit-gate.js:267' }); /* التدقيق مايوقفش العملية */ }
}
function setGateOff(on, user) {
  const before = gateOff() ? 'on' : 'off';
  const v = on ? 'on' : 'off';
  D.setSetting(GATE_FLAG, v, user);   // setSetting بيسجل setting_update لوحده
  try { D.audit(String(user || 'system'), on ? 'credit_gate_disabled' : 'credit_gate_enabled', 'settings', GATE_FLAG, { before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'credit-gate.js:273' }); /* التدقيق مايوقفش الحفظ */ }
  return { ok: true, credit_gate_off: v };
}

// قرار main ٢٢ ديسمبر ٢٠٢٦: الالتزام الائتماني بيعدّ كل النقلات غير الملغاة، معتمدة أو لأ.
// السبب: compute.js:408 بيصفّر cinv/sinv لحد الموافقة الإدارية، فالنقلة اللي اتلتزم بيها فعلًا
// مش بتظهر في balance — وسقف ائتمان مش بيعدّ الالتزام = سقف مش موجود.
// مش بنعدّ العرض اللي ليه wo_quote لأنه أصلا محسوب في open_wo_value.
function mode() {
  // CREDIT-GATE-THREE-KEYS (١ يناير ٢٠٢٧): قرار الائتمان من مصدر واحد.
  //   قبل كده كان فيه تلات مفاتيح لنفس القرار: الإعداد credit_gate_mode (collect.creditMode)،
  //   متغير البيئة CREDIT_GATE_MODE (هنا)، ومفتاح credit_gate_off اللي كان بيلغي البوابة من تحت الاتنين.
  //   بقى: الإعداد الأول · البيئة بديل لما الإعداد مش موجود · المفتاح القديم بيطفي **بس** لما مفيش وضع
  //   مكتوب، فمفتاح مايلغيش وضع صريح (block يفضل block).
  let raw = null;
  try { const s = D.getSettings() || {}; raw = s.credit_gate_mode == null ? null : String(s.credit_gate_mode).trim().toLowerCase(); } catch (e) { raw = null; }
  // قيمة مكتوبة وغلط = منع. مالناش نرجع لمفتاح تاني يفتح البوابة على قيمة غلط.
  if (raw !== null && raw !== '') return (raw === 'warn' || raw === 'off') ? raw : 'block';
  // مفيش وضع مكتوب: المفتاح القديم بيتحوّل لـ'off' (توافق للخلف)، وبعده متغير البيئة، وبعده منع.
  if (gateOff()) return 'off';
  const env = String(process.env.CREDIT_GATE_MODE || '').trim().toLowerCase();
  if (env === 'block' || env === 'warn' || env === 'off') return env;
  return 'block';
}
// CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO (١ يناير ٢٠٢٧): رقم واحد للمديونية بيستخدمه المكانين اللي
//   بيهمّ: البوابة (evaluate) وشاشة حدود الائتمان (creditlimits.list). نفس الحساب بالحرف —
//   الرصيد المستحق + التزامات أوامر الشغل (open_wo_value) + النقلات المتعهَّد بها (holdValue).
//   مش مصدر جديد ومش توحيد للمصادر: ده الرقم اللي البوابة بتقرر بيه، وبيتعرض بدل ما يتخمّن في مكان تاني.
function debtOf(clientCode) {
  const code = String(clientCode || '');
  let R;
  try { const c = K.computeAll(); R = c.R || c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.debtOf' }); return null; }
  let p = (R.parties || []).find((x) => x.code === code);
  if (!p) {
    // نفس مسار evaluate: الطرف اللي لسه مالوش فواتير مش بيظهر في R.parties.
    const m = R.maps && R.maps.par && typeof R.maps.par.get === 'function' ? R.maps.par.get(code) : null;
    if (m) p = { code, name: m.name || code, credit_limit: m.credit_limit, credit_days: m.credit_days, balance: m.balance, open_wo_value: m.open_wo_value, credit_status: m.credit_status };
  }
  if (!p) {
    try {
      const r = D.db.prepare('SELECT code, name, credit_limit, credit_days FROM parties WHERE code=?').get(code);
      if (!r) return null;
      let _bal = 0;
      try { const _st = K.statement(code, null); if (_st && _st.party) _bal = N(_st.party.balance); } catch (e) { _bal = 0; }
      p = { code: r.code, name: r.name, credit_limit: r.credit_limit, credit_days: r.credit_days, balance: _bal, open_wo_value: 0 };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.debtOf.db' }); return null; }
  }
  const balance = r2(N(p.balance));
  const wo = r2(N(p.open_wo_value));
  let held = 0;
  try { held = r2(holdValue(R, code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'credit-gate.debtOf.hold' }); held = 0; }
  return { client: code, name: p.name || code, limit: N(p.credit_limit), days: N(p.credit_days),
    balance, open_wo_value: wo, held, open: r2(balance + wo + held), credit_status: p.credit_status || null };
}

module.exports = { check, orderValue, tripValue, evaluate, debtOf, mode, termsClass, prepaidOf, prepaidOn, gateOff, setGateOff, skipAudit, GATE_FLAG, approvalGate, holdValue };   // holdValue: تصدير للفحص (CREDIT-COMMITMENT-ALL-OPS) — دالة نقية
