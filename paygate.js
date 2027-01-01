'use strict';
// بوابة الدفع قبل «تم التحميل» (بند ٢ — مسار الفلوس، قرار محمد ٢٠٢٦-١٢-١٧):
// مفيش تحميل بضاعة قبل ما يتحقق مستحق مرحلة الوصول (العربون + عند الوصول) من التحصيل المعتمد.
// النسب من paysched.js (المصدر الوحيد — مفيش رقم مكتوب هنا).
// المتحصل = قيود «تحصيل من عميل» المعتمدة على النقلة نفسها + نصيب النقلة من دفعات أمر الشغل،
// وبتتوزع بنسبة قيمة النقلة من إجمالي قيمة نقلات الأمر (عشان العربون اللي بيتدفع على الأمر كله يتحسب).
// الوضع من الإعداد load_pay_gate_mode: block (يمنع) / warn (يسجل بس) / off. الافتراضي block (أمر-٢٦٨، محمد ٢٣ ديسمبر ٢٠٢٦).
// الاستثناء: مسؤول مالي (scope.moneyBoss) + سبب مكتوب ٥ حروف على الأقل، وبيتسجل في audit باسمه.
const D = require('./db');
const { ST } = require('./statuses');   // GATES-KEYED-ON-FREE-TEXT: قيم البوابات من مصدر واحد
const SK = require('./statuskeys');     // GATES-179: دالة التحويل الواحدة للحالة
const K = require('./compute');
const PS = require('./paysched');

const MODES = ['warn', 'block', 'off'];
// أمر-٢٦٨ (محمد، ٢٣ ديسمبر ٢٠٢٦): الافتراضي **block** للبوابتين — مفيش تحرك قبل العربون
// ومفيش تحميل قبل المستحق. (اللي كان قبل كده warn بقرار 224344404 اتلغى بالأمر ده.)
// المنع بس: صفر خصم وصفر حركة فلوس تلقائية.
const DEF_MODE = 'block';
// المفتاح دايمًا موجود من الإعدادات، فالسطر ده مش بيتنفذ في التشغيل العادي — بس لو حد شاله،
// الحماية مايصحّش ترجع مفتوحة. ده أسوأ حالة ممكنة في بوابة فلوس.
const KEY = 'load_pay_gate_mode';
const MOVE_KEY = 'move_pay_gate_mode';   // UJ-DEP-26: بوابة الديبوزيت قبل التحرك (مرحلة ٥)
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);

function mode() {
  const N = require('./warngate').norm;   // 2026-12-22: boolean مش نص
  let v = '';
  try { v = N((D.getSettings() || {})[KEY]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:30' }); v = ''; }
  if (!v) v = N(process.env.LOAD_PAY_GATE_MODE);
  if (MODES.includes(v)) { require('./setaudit').noteSet(KEY); return v; }
  require('./setaudit').noteFallback(KEY, DEF_MODE);   // الافتراضي مقصود — بس بيتسجل مرة عشان يبان
  return DEF_MODE;
}

// UJ-DEP-26 (2026-12-20): بوابة الديبوزيت قبل **التحرك للتحميل** (مرحلة ٥) — مفيش تحرك قبل العربون.
// بتمنع التحرك وبس: صفر خصم وصفر حركة فلوس تلقائية — نفس فلسفة بوابة التحميل، ونفس جدول السداد.
function moveMode() {
  const N = require('./warngate').norm;   // 2026-12-22: boolean مش نص
  let v = '';
  try { v = N((D.getSettings() || {})[MOVE_KEY]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:42' }); v = ''; }
  if (!v) v = N(process.env.MOVE_PAY_GATE_MODE);
  if (MODES.includes(v)) { require('./setaudit').noteSet(MOVE_KEY); return v; }
  require('./setaudit').noteFallback(MOVE_KEY, DEF_MODE);
  return DEF_MODE;
}

// المتحصل المعتمد على النقلة (بعملة حساب العميل على النقلة)
function paidFor(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return { own: 0, offer_level: 0, share: 0, collected: 0 };
  const cur = K.curOf(o.c_cur);
  let rows = [];
  try {
    // GATES-179: كان الشرط كله نص عربي جوه SQL (النوع + الحالة المالية + الاعتماد).
    // الاستعلام بقى يرجّع الحالة الخام، والقرار في JS بمفتاح حالة واحد (resolveStatusKey).
    rows = D.db.prepare(
      'SELECT operation, offer, net, currency, type, review, void, source_ref FROM ledger' +
      ' WHERE (operation=? OR (offer=? AND COALESCE(operation,\'\')=\'\'))'
    ).all(opCode, o.offer || '');
    // INDIVIDUAL-GATE-NEEDS-COLLECTION (١ يناير ٢٠٢٧): تعريف واحد للتحصيل المعتمد — نوع «تحصيل من عميل»
    //   (ST.LEDGER_CLIENT_COLLECT) + اعتماد (ST.APPROVED) + مش ملغي (ST.YES). مفيش تعريف تاني في الموديول.
    rows = rows.filter((r) => String(r.type || '') === String(ST.LEDGER_CLIENT_COLLECT)
      && String(r.void || '').trim() !== String(ST.YES)
      && (String(r.review || '').trim() === String(ST.APPROVED) || SK.resolveStatusKey(r.review).key === 'approved'));
  } catch (e) { require('./gatefail').throwGate('paygate.paidFor', e, { op: String(opCode || '') }); }   // كان rows = []: «مفيش مستحقات» = البوابة تعدي
  // PAY-LEDGER-LINK: الربط بيتبني من نفس الصفوف المعتمدة غير الملغية اللي «own» بيعدّها —
  //   فقيد ملغي (رد/إلغاء دفعة) مايمنعش الدفعة الأصلية من إنها تتحسب من bol_payments.
  const _linked = new Set();
  for (const r of rows) { const _sr = String(r.source_ref || ''); if (_sr.slice(0, 4) === 'PAY:') { const _m = _sr.slice(4).trim(); if (_m) _linked.add(_m); } }
  let own = 0, offerLevel = 0;
  for (const r of rows) {
    if (K.curOf(r.currency) !== cur) continue;
    if (String(r.operation || '') === opCode) own += num(r.net);
    else if (!r.operation && o.offer && String(r.offer || '') === o.offer) offerLevel += num(r.net);
  }
  let share = 0;
  if (offerLevel > 0) {
    const trips = (comp.R.operations || []).filter((x) => x.offer === o.offer && x.status !== ST.OP_CANCELED && K.curOf(x.c_cur) === cur);
    const totalVal = trips.reduce((a, x) => a + num(x.client_price), 0);
    const mine = num(o.client_price);
    if (totalVal > 0 && mine > 0) share = offerLevel * mine / totalVal;
  }
  // PAYMENTS-TO-LEDGER (٣٠/١٢/٢٠٢٦): الدفعات اللي بتتسجل من POST /api/payments بتروح bol_payments ومفيش كود بيحوّلها لليدجر،
  //   فالبوابة كانت بتقرا «المتحصل = ٠» رغم إن الدفعة مسجلة ومدفوعة. بنحسب الدفعات المدفوعة على النقلة بنفس عملتها.
  //   (لو الدفعة اتحوّلت لليدجر بعدين لازم تتشال من هنا عشان ما تتعدّش مرتين.)
  // PAY-LEDGER-LINK (١ يناير ٢٠٢٧ — قرار محمد 329166478): الدفعات القديمة (قبل ٣١ ديسمبر) في bol_payments **بس**
  //   وملهاش قيود، والجديدة بتعمل قيد ليدجر بربط ثابت `ledger.source_ref = 'PAY:<id>'` (payments.js).
  //   فالبوابة تعدّ: قيود الليدجر المعتمدة (own + share) + دفعات bol_payments **اللي ملهاش ربط** فقط.
  //   من غير الاستثناء ده الدفعة الواحدة كانت بتتحسب مرتين، والبوابة تعدّي تحميل/تسليم قبل تحصيل النص.
  let payments = 0;
  // GATES-179: مفيش نص عربي في شرط SQL — بنجيب الحالة الخام والقرار في JS.
  try {
    // ١ يناير ٢٠٢٧: الدفعة الملغية (voided_at) ما تتعدّش — القيد بتاعها بقى ملغي، فلو رجعت تتعدّ من bol_payments
    //   تبقى البوابة شايفة تحصيل مش موجود. العمود بيتقري لو موجود (قاعدة قديمة قبل الهجرة ما توقعش البوابة).
    const _hasVoid = (() => { try { return D.db.prepare('PRAGMA table_info(bol_payments)').all().some((c) => String(c.name) === 'voided_at'); } catch (e) { return false; } })();
    const _pr = D.db.prepare('SELECT id, amount, cur, status' + (_hasVoid ? ", COALESCE(voided_at,'') AS vd" : '') + ' FROM bol_payments WHERE operation=?').all(opCode);
    for (const r of _pr) {
      if (_hasVoid && String(r.vd || '').trim()) continue;   // دفعة ملغية
      if (_linked.has(String(r.id))) continue;   // الدفعة اتحوّلت لقيد ليدجر ⇒ تتعدّ من الليدجر بس
      if (K.curOf(r.cur) === cur && String(r.status || '').trim() === 'مدفوعة') payments += num(r.amount);
    }
  }
  catch (e) { require('./gatefail').throwGate('paygate.paidFor.payments', e, { op: String(opCode || '') }); }
  return { own: r2(own), offer_level: r2(offerLevel), share: r2(share), payments: r2(payments), collected: r2(own + share + payments) };
}

// DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS (٣٠/١٢/٢٠٢٦): مصدر واحد للمبلغ اللي على العميل.
//   البوابات كانت بتحسب النسب على client_price (سعر النقلة قبل الإداري)، والفاتورة (cinv) بتحمل الإداري ٣٪،
//   فبوابة التسليم طلبت ٢٢٬١٤٥ وبوابة التحميل طلبت ١٠٪ من ٢١٬٥٠٠ = ٢٬١٥٠. الرقم بقى واحد للاتنين.
//   الافتراضي بيجيب الإداري من نفس مصدر الفاتورة (adminfee.feeOf) — مفيش نسبة مكتوبة في الملف ده.
function clientTotalDue(o) {
  if (!o) return 0;
  const inv = num(o.cinv);
  if (inv > 0) return r2(inv);
  const cp = num(o.client_price);
  if (!(cp > 0)) return 0;
  // ==========================================================================
  // M-436 (قرار محمد ١ يناير ٢٠٢٧): الإداري (٣٪ × B) **جوّه** سعر العميل T، مش فوقه.
  //   قبل كده كانت البوابة بتحسب cp + adminfee، فالعربون ١٠٪ كان بيتحسب على ١٠٣٪ من السعر
  //   (١٠٣٠ بدل ١٠٠٠ على نقلة ١٠٬٠٠٠) — نفس العيب اللي اتصلح في الفاتورة والكشف.
  //   مستحق العميل = T = client_price. الإداري لسه بيظهر في moneyBreakdown كسطر تفصيل **جوّه** السعر.
  // ==========================================================================
  return r2(cp);
}
// تفصيل الرقم اللي البوابة بتقيس عليه: سعر النقلة + الإداري + أي بند تاني في الفاتورة + الإجمالي.
//   الهدف: الإداري مايبقاش رقم غامض — يظهر بنسبته ومبلغه في رد البوابة.
function moneyBreakdown(o) {
  const cp = num(o && o.client_price);
  let admin = 0, pct = 0;
  try { admin = num(require('./adminfee').feeOf(o)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:109' }); admin = 0; }
  try { pct = num(require('./adminfee').rateFor(o && o.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:110' }); pct = 0; }
  const total = clientTotalDue(o);
  // M-436: الإداري سطر تفصيل جوّه السعر — فالباقي اللي فوق السعر = total − cp (مش ناقص الإداري كمان).
  return { price: r2(cp), admin_fee: r2(admin), admin_fee_pct: pct, extra: r2(total - cp), total: r2(total) };
}

// LOAD-GATE-DEPOSIT-ONLY (٣٠/١٢/٢٠٢٦، قاعدة محمد: ١٠٪ عربون · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ):
//   البوابة كانت بتطلب (عربون + عند الوصول) = ٦٠٪ **قبل** التحميل، والـ٥٠٪ موعدها بعد التحميل مش قبله.
//   المطلوب قبل التحميل = العربون بس (p[0])، زي بوابة التحرك بالحرف (requiredMove).
function required(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  const p = PS.pcts();
  // DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS: النسبة على مستحق العميل (فيه الإداري) مش على سعر النقلة الخام
  return r2(clientTotalDue(o) * p[0] / 100);
}

// DEAD-GUARDS-NEVER-WIRED (٢٥ ديسمبر ٢٠٢٦): اتشالت requiredDeposit — كانت نسخة بالحرف من
// requiredMove (نفس المعادلة) وصفر نداءات. التحصيل الفعلي في checkMove/guardMove
// (stages.js:164 و٢٧٩) اللي بيستخدموا requiredMove، فمفيش أي نقص تغطية.

// ---------------------------------------------------------------------------
// UNLOAD-GATE-ON-PAYMENT (قرار محمد ١ يناير ٢٠٢٧ ٢:٢٦ص · البند صف ٢٤٣٧ · DEF-353):
//   «مفيش تحميل قبل التحصيل — باستثناء عميل له حد ائتماني».
//   الحد الائتماني المعتمد = parties.credit_limit (الافتراضي **صفر** — BR-01). يعني:
//     • مفيش حد مسجّل أو الحد صفر ⇒ البوابة مقفولة زي ما هي، مفيش استثناء بالفئة النصية.
//     • الحد موجود ويغطي (الالتزام الحالي + الناقص) ⇒ التحميل يعدي، والسماح بيتسجل في التدقيق.
//   الالتزام الحالي من credit-gate.evaluate (نفس مصدر شاشة العميل) — مفيش حساب تاني للائتمان هنا.
// ---------------------------------------------------------------------------
let _creditMemo = null;
function creditCover(o, missing) {
  const code = String((o && o.client) || '').trim();
  if (!code) return { ok: false, why: 'NO_CLIENT', limit: 0, missing: r2(missing) };
  let p = null;
  try { p = D.db.prepare('SELECT code, name, credit_limit, credit_days FROM parties WHERE code=?').get(code); }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:creditCover' }); return { ok: false, why: 'PARTY_READ_FAILED', client: code, limit: 0, missing: r2(missing) }; }
  if (!p) return { ok: false, why: 'NO_PARTY', client: code, limit: 0, missing: r2(missing) };
  const limit = num(p.credit_limit);
  const base = { client: code, name: p.name || code, limit: r2(limit), credit_days: num(p.credit_days), missing: r2(missing) };
  if (!(limit > 0)) return Object.assign(base, { ok: false, why: 'NO_LIMIT', open: 0, after: r2(missing) });
  // تقييم الائتمان بيكلّف computeAll — البوابة بتتنادى لكل نقلة في شاشات القوايم،
  //   فالتقييم بيتخزن ٥ ثواني لكل عميل (نفس الالتزام داخل الرندر الواحد، ومفيش قراءة متكررة).
  const _now = Date.now();
  if (!_creditMemo || _now - _creditMemo.at > 5000) _creditMemo = { at: _now, by: new Map() };
  let ev;
  if (_creditMemo.by.has(code)) ev = _creditMemo.by.get(code);
  else {
    try { ev = require('./credit-gate').evaluate(code, 0, { payTerms: 'credit' }); }
    catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:creditCover.evaluate' }); ev = null; }
    _creditMemo.by.set(code, ev);
  }
  // فشل قراءة الالتزام = «مش عارف» ⇒ مقفول (نفس قاعدة PAY-GATE-FAIL-CLOSED)
  if (!ev) return Object.assign(base, { ok: false, why: 'CREDIT_UNKNOWN', open: null, after: null });
  const open = r2(num(ev.open));
  const after = r2(open + missing);
  return Object.assign(base, { ok: after <= limit + 0.009, why: after <= limit + 0.009 ? 'WITHIN_LIMIT' : 'OVER_LIMIT', open, after });
}

// فحص من غير أي كتابة. why موجود = الحالة مش قابلة للحساب (مش خطأ في النقلة)
function check(opCode, comp) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return { ok: true, why: 'NO_OP', mode: mode() };
  if (String(o.status || '') === ST.OP_CANCELED) return { ok: true, why: 'CANCELED', mode: mode() };
  // DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS (٣٠/١٢/٢٠٢٦): الأساس = مستحق العميل زي الفاتورة (سعر النقلة + الإداري ٣٪).
  //   قبل كده: base = client_price ⇒ البوابة طلبت ٢٬١٥٠ والفاتورة ٢٢٬١٤٥، والـ٦٤٥ (admin_fee_pct 0.03) ماكانتش ظاهرة في أي تفصيل.
  const base = clientTotalDue(o);
  const bd = moneyBreakdown(o);
  const m = mode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  // TRIP-MOVES-WITH-NO-PRICE (بند 104): «مفيش سعر» = البوابة مقفولة. قبل كده كانت ok:true،
  // فنقلة من غير سعر عميل (c_rate فاضي ⇒ client_price = null) كانت تتحرك وتتنفّذ وتفضل بلا فاتورة.
  // القاعدة نفسها اللي في حارس الصرف: «مش عارف = مقفول». مفيش أي نسبة أو مبلغ جديد هنا.
  if (!(base > 0)) return { ok: false, why: 'NO_PRICE', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur) };
  const paid = paidFor(comp, opCode);
  const req = required(comp, opCode);
  const missing = r2(Math.max(0, req - paid.collected));
  // GATES-179: قرار التحصيل بعد التسليم بيتحسب هنا كمان بنفس الدالة الواحدة (تقارير الأوبس).
  const collection = clientCollectionDue(o, { collected: paid.collected });
  // UNLOAD-GATE-ON-PAYMENT: الناقص يقفل البوابة إلا لو العميل له حد ائتماني معتمد يغطيه.
  const credit = missing > 0.009 ? creditCover(o, missing) : null;
  const creditOk = !!(credit && credit.ok);
  return {
    ok: (missing <= 0.009) || creditOk, why: creditOk ? 'CREDIT_LIMIT' : null,
    reason: creditOk ? 'CREDIT_LIMIT' : (missing > 0.009 ? 'BALANCE_OPEN' : 'PAID'),
    credit: credit, credit_ok: creditOk, mode: m, cur: K.curOf(o.c_cur),
    required: req, collected: paid.collected, missing,
    own: paid.own, offer_share: paid.share, base,
    price: bd.price, admin_fee: bd.admin_fee, admin_fee_pct: bd.admin_fee_pct, extra: bd.extra, money: bd,
    pcts: PS.pcts(), collection: collection,
  };
}

// ---------- GATES-179: متى يصبح مستحق العميل قابلًا للتحصيل ----------
// دالة نقية واحدة: تاخد الرحلة والمدفوعات، وترجّع قرارًا واحدًا (مسموح/مرفوض) مع المبلغ المستحق
// وكود السبب. مفيش مقارنة نص عربي هنا — كلها على مفتاح الحالة من resolveStatusKey.
// أي حالة مش معروفة = ممنوع (فشل مغلق)، وكود UNKNOWN_STATUS.
const DUE_MSG = {
  DUE: { ar: 'المستحق بعد التسليم', en: 'Due after delivery' },
  NOTHING_DUE: { ar: 'مفيش مستحق على الرحلة', en: 'Nothing is due on this trip' },
  COLLECT_NOT_DELIVERED: { ar: 'المستحق بعد التسليم', en: 'Due after delivery' },
  NO_COLLECTION_CANCELLED: { ar: 'الرحلة ملغاة — مفيش تحصيل', en: 'The trip is cancelled — nothing to collect' },
  CLOSED_BUT_DUE: { ar: 'الرحلة مقفولة ماليًا وفيها مستحق — المالية تراجعها', en: 'The trip is financially closed with an amount still due — finance will review it' },
  UNKNOWN_STATUS: { ar: 'حالة الرحلة غير معروفة — التحصيل موقوف للمراجعة', en: 'The trip status is unknown — collection is on hold for review' },
};
function clientCollectionDue(op, payments) {
  const o = op || {};
  const k = SK.resolveStatusKey(o.status);
  const paidRaw = payments == null ? 0 : (payments.collected != null ? payments.collected : (payments.paid != null ? payments.paid : payments));
  const paid = num(paidRaw);
  // DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS: المستحق = مستحق العميل زي الفاتورة (فيه الإداري)، مش سعر النقلة الخام
  const amount = clientTotalDue(o);
  const base = { op: o.code || null, key: k.key, known: k.known, amount: r2(amount), paid: r2(paid) };
  const no = (code, extra) => Object.assign(base, { ok: false, due: 0, code: code, message_ar: DUE_MSG[code].ar, message_en: DUE_MSG[code].en }, extra || {});
  if (!k.known) return no('UNKNOWN_STATUS');
  if (k.key === 'cancelled' || k.key === 'void') return no('NO_COLLECTION_CANCELLED');
  if (k.key !== 'delivered' && k.key !== 'closed') return no('COLLECT_NOT_DELIVERED');
  const due = r2(Math.max(0, amount - paid));
  if (!(due > 0.009)) return no('NOTHING_DUE');
  if (k.key === 'closed') return no('CLOSED_BUT_DUE', { due: due });
  return Object.assign(base, { ok: true, due: due, code: 'DUE', message_ar: DUE_MSG.DUE.ar, message_en: DUE_MSG.DUE.en });
}

// الحارس اللي بيتنادى من مسارات الكتابة. بيرمي خطأ 400 في وضع block.
function guard(opCode, u, input, comp) {
  const m = mode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  // PAY-GATE-FAIL-CLOSED (قرار main ٢٢ ديسمبر ٢٠٢٦): الحساب اللي وقع مايفتحش البوابة.
  // قبل كده كان بيرجع ok:true — يعني أي عطل في الحساب يفتح الصرف. دلوقتي بيقفل ويمشي على
  // نفس مسار الاستثناء: مسؤول مالي + سبب مكتوب ٥ حروف + تسجيل في التدقيق باسمه.
  let compFail = null;
  if (!comp) { try { comp = K.computeAll(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:197' }); compFail = (e && e.message) || 'compute failed'; } }
  const r = compFail ? { ok: false, why: 'COMPUTE_FAILED', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(null), error: compFail, message: 'حساب النقلة وقع — بوابة الدفع مقفولة لحد ما الحساب يرجع.' } : check(opCode, comp);
  const who = (u && (u.name || u.username)) || 'system';
  if (r.ok) {
    // UNLOAD-GATE-ON-PAYMENT: كل سماح بحد ائتماني بيتسجل — سماح من غير أثر مرفوض.
    if (r.why === 'CREDIT_LIMIT') {
      try { D.audit(who, 'load_pay_gate_credit_allow', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, credit: r.credit }); }
      catch (e) { try { require('./auditfail').write({ action: 'load_pay_gate_credit_allow', entity: 'operations', entity_id: opCode, username: who, detail: { required: r.required, collected: r.collected, missing: r.missing, credit: r.credit } }, e); } catch (x) { require('./procsafe').note('swallowed_write', x, { where: 'paygate.js:guard.credit_allow' }); } }
    }
    return r;
  }
  // UNLOAD-GATE-ON-PAYMENT: وكل رفض بيتسجل — القفل من غير أثر بيبان كعطل.
  try { D.audit(who, 'load_pay_gate_reject', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, reason: r.reason || null, credit: r.credit || null, mode: m }); }
  catch (e) { try { require('./auditfail').write({ action: 'load_pay_gate_reject', entity: 'operations', entity_id: opCode, username: who, detail: { required: r.required, collected: r.collected, missing: r.missing, reason: r.reason || null, credit: r.credit || null } }, e); } catch (x) { require('./procsafe').note('swallowed_write', x, { where: 'paygate.js:guard.reject' }); } }
  const why = String((input && (input.pay_gate_override || input.load_override)) || '').trim().slice(0, 300);
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:205' }); boss = false; }
  if (boss && why.length >= 5) {
    // SILENT-CATCH-MONEY (٢٨ ديسمبر ٢٠٢٦، main ١٠:٣٢م): تجاوز بوابة الدفع كان بيسجّل التدقيق في
    // `catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:208' });}` — يعني تجاوز تحصيل يقدر يعدّي **من غير أثر**. الفشل بقى في auditfail.
    try { D.audit(who, 'load_pay_gate_override', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, reason: why, pcts: r.pcts }); }
    catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'paygate.js:210' }); try { require('./auditfail').write({ action: 'load_pay_gate_override', entity: 'operations', entity_id: opCode, username: who, detail: { required: r.required, collected: r.collected, missing: r.missing, reason: why } }, e); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'paygate.js:210' });} }
    return Object.assign({ override: true }, r);
  }
  if (m === 'warn') {
    try { D.audit(who, 'load_pay_gate_warn', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, role: (u && u.role) || null, pcts: r.pcts }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'paygate.js:214' }); try { require('./auditfail').write({ action: 'load_pay_gate_warn', entity: 'operations', entity_id: opCode, username: who, detail: { required: r.required, collected: r.collected, missing: r.missing, role: (u && u.role) || null } }, e); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'paygate.js:214' }); } }
    return Object.assign({ warn: true }, r);
  }
  // COMPUTE_FAILED معندوش نسب ولا مبالغ — رسالته جاهزة، ومابيمشيش على نص النسب (كان بيرمي TypeError)
  if (r.why === 'COMPUTE_FAILED') {
    const e0 = new Error(String(r.message || 'حساب النقلة وقع — بوابة الدفع مقفولة.') + ' المالية تقدر تفتح البوابة بسبب مكتوب من مسؤول مالي، والاستثناء بيتسجل باسمه.');
    e0.status = 409; e0.code = 'PAY_GATE';
    throw e0;
  }
  if (r.why === 'NO_PRICE') {
    const e0 = new Error('مفيش تحميل لنقلة من غير سعر: سعر العميل على النقلة ' + opCode + ' مش محسوب (الريت/الكمية ناقصة) — سجّل السعر الأول، وبعدها البوابة هتحسب المستحق.');
    e0.status = 409; e0.code = 'PAY_GATE'; e0.gate = { why: 'NO_PRICE', required: 0, collected: 0, missing: 0, cur: r.cur || '' };
    throw e0;
  }
  const _cr = r.credit || null;
  const _crLine = _cr
    ? (_cr.why === 'NO_LIMIT' || _cr.why === 'NO_PARTY' || _cr.why === 'NO_CLIENT'
      ? ' العميل ' + (_cr.name || _cr.client || '') + ' ملوش حد ائتمان معتمد (الافتراضي صفر).'
      : ' حد العميل الائتماني ' + num(_cr.limit).toLocaleString('en-US') + ' والالتزام بعده ' + num(_cr.after).toLocaleString('en-US') + ' — الناقص مش مغطّى.')
    : '';
  const msg = 'مفيش تحميل قبل الدفع: مستحق مرحلة الوصول (' + r.pcts[0] + '% + ' + r.pcts[1] + '%) = ' +
    r.required.toLocaleString('en-US') + ' ' + r.cur + '، والمتحصل المعتمد على النقلة ' + r.collected.toLocaleString('en-US') +
    ' ' + r.cur + ' — ناقص ' + r.missing.toLocaleString('en-US') + ' ' + r.cur + '.' + _crLine + ' ' +
    'سجّل التحصيل من شاشة الحسابات، أو استثناء بسبب مكتوب من مسؤول مالي.';
  const e = new Error(msg);
  e.status = 409; e.code = 'PAY_GATE';
  throw e;
}

// ---- بوابة التحرك من غير ديبوزيت (UJ-DEP-26) ----
// المطلوب قبل التحرك هو نصيب العربون وحده من جدول السداد (paysched[0])، مش نصيب الوصول كمان.
// نفس الوضع والاستثناء بتاع بوابة التحميل: warn بيسجل، block بيمنع، off بيسيبها.
function requiredMove(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  const p = PS.pcts();
  // DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS: النسبة على مستحق العميل (فيه الإداري) مش على سعر النقلة الخام
  return r2(clientTotalDue(o) * p[0] / 100);
}

function checkMove(opCode, comp) {
  // UJ-MOVE-GATE-ONE: نسخة واحدة بس من الدالة. كانت مكررة مرتين — التانية بتقرا mode() (بوابة التحميل)
  // بدل moveMode() (بوابة التحرك)، فمفتاح move_pay_gate_mode ماكانش بيعمل حاجة.
  const m = moveMode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  if (!comp) { try { comp = K.computeAll(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:253' }); return { ok: false, why: 'COMPUTE_FAILED', mode: m, error: (e && e.message) || null }; } }
  const o = comp && comp.maps && comp.maps.ops ? comp.maps.ops.get(opCode) : null;
  // UJ-MOVE-FAILCLOSED: كل «مش عارف» = مقفول (قرار محمد 2026-12-22: الحارس يفضل مقفول عند العطل)
  if (!o) return { ok: false, why: 'NO_OP', mode: m };
  // CANCELED: الفحص بيرجع مقفول (زي payoutgate) — بس الحارس بيمرّرها برسالتها، مش برسالة ديبوزيت.
  if (String(o.status || '') === ST.OP_CANCELED) return { ok: false, why: 'CANCELED', mode: m };
  // PAY-GATE-FAIL-CLOSED (قرار main ٢٢ ديسمبر ٢٠٢٦): «الفاضي مش إعفاء».
  // الإعفاء لازم فئة معروفة ومكتوبة — عميل من غير فئة بيدفع، ولو فيه سبب حقيقي للإعفاء
  // يتكتب في الفئة مش في الفراغ. (ده يقلب قرارًا أقدم كان بيعفي «فاضي» كمان.)
  const cls = String(o.c_class || '').trim();
  // TRIP-MOVES-WITH-NO-PRICE (بند 104): فحص السعر قبل إعفاء الفئة — نقلة بلا سعر مالهاش عربون نحاسبه،
  // فالإعفاء هنا معناه تتحرك بلا سعر خالص. «مش عارف = مقفول» بتتقدم على الإعفاء.
  if (!(num(o.client_price) > 0)) return { ok: false, why: 'NO_PRICE', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur), pct: PS.pcts()[0], client_class: cls };
  // قرار محمد ٢٨ ديسمبر (282241170): «الإعفاء = فئة شركة + بيانات كاملة» · «١٠٠٪ بس تعفي — مفيش استثناء».
  // ده بيضيّق قرار ١٩ ديسمبر — «مصنع» طلع من الإعفاء. النسبة من docscore.partyScore.
  // fail-closed: أي فشل في حساب النسبة = مش معفي (والفاضي مش معفي).
  let _ds = null;
  try { _ds = require('./docscore').partyScoreOf(o.client); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:270' }); _ds = null; }
  // ٢٨ ديسمبر ٢٠٢٦ (محمد ٨:٠٧م، عبر main): **مفيش إعفاء تلقائي للفردي** — نسبة التوثيق مش بتعفي
  // لوحدها. الإعفاء قرار يدوي من لوحة التحكم على عميل محدد (depositexempt)، والشركات الكاملة
  // التوثيق زي ما هي. الاثنين إعفاء صريح مسجّل، مش استنتاج من نسبة.
  if (cls === ST.CLIENT_COMPANY && _ds && _ds.pct === 100) return { ok: true, why: 'CLIENT_EXEMPT', mode: m, client_class: cls, doc_pct: 100, doc_missing: [] };   // GATES-ARABIC: القيمة من الثابت مش نص
  try { const _ex = require('./depositexempt').activeFor(D.db, o.client); if (_ex) return { ok: true, why: 'MANUAL_EXEMPT', mode: m, client_class: cls, exempt_by: _ex.granted_by || null, exempt_at: _ex.granted_at || null, exempt_reason: _ex.reason || null }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:275' }); /* فشل القراءة = مفيش إعفاء (فشل مغلق) */ }
  // PAYGATE-INDIVIDUAL-ONLY (بند 2701) / BR02-DEPOSIT-INDIVIDUAL-ONLY (بند 2877) — قرار main ١ يناير ٢٠٢٧:
  //   **الفردي بس** اللي بيقف على العربون. الشركة والوكيل بيعدّوا بقبول صريح لشروط الدفع مسجّل
  //   باسم اللي قبله ووقته (paytermsaccept) — مش بحقل قديم ولا owner_ok. الافتراضي مقفول:
  //   مفيش قبول = مفيش تحميل. الترتيب (قرار main ١ يناير ٢٠٢٧): الإعفاء اليدوي الأول (قرار بني آدم موثّق)،
  //   وبعده قبول شروط الدفع، وبعده بوابة العربون. إعفاء الشركة بالتوثيق ١٠٠٪ (قرار ٢٨ ديسمبر) فضل زي ما هو قبله.
  // الفئة من ملف الطرف نفسه (parties.client_class) — مش من c_class المحسوبة على النقلة،
  // لأنها بترجع «شركة» كافتراضي لفردي كمان، وكانت هتقفل شغل الأفراد على قبول شروط دفع.
  let _pcls = '';
  try { const _p = D.db.prepare('SELECT client_class FROM parties WHERE code=?').get(String(o.client || '')); _pcls = String((_p && _p.client_class) || '').trim(); } catch (e) { _pcls = ''; }
  const _org = _pcls === ST.CLIENT_COMPANY || _pcls === 'وكيل';
  if (_org) {
    let _acc = null;
    try { _acc = require('./paytermsaccept').get(opCode); } catch (e) { _acc = null; }
    if (!_acc) return { ok: false, why: 'PAYTERMS_ACCEPT_MISSING', mode: m, client_class: _pcls || cls, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur), pct: PS.pcts()[0] };
    return { ok: true, why: 'PAYTERMS_ACCEPTED', mode: m, client_class: _pcls || cls, accepted_by: _acc.accepted_by, accepted_at: _acc.accepted_at, pct: PS.pcts()[0] };
  }
// 2026-12-28 (بند PAYGATE-فرع-ميت): هنا كان فرع `if (!(base > 0)) return { ok: true, why: 'NO_PRICE' }`
  //   — **مش بيتنفّذ أبدًا**، لأن فوقه بسطرين `if (!(num(o.client_price) > 0)) return { ok:false, why:'NO_PRICE' }`
  //   وclient_price مايتغيّرش بينهم. والأخطر: لو حد وصّله يوم، بيرجّع ok:true لنقلة بلا سعر = بوابة مفتوحة.
  //   اتشال. الأساس بيتقرا من نفس الرقم اللي اتفحص فوق.
  const base = num(o.client_price);
  const paid = paidFor(comp, opCode);
  // INDIVIDUAL-GATE-NEEDS-COLLECTION (١ يناير ٢٠٢٧): المصدر الوحيد للمتحصل = استعلام الليدجر المعتمد.
  //   قرار main بعد مراجعة كلود: **ممنوع Math.max** — لو الصف المحسوب (`camt`) أقدم/أعلى من الحقيقة،
  //   الأكبر بيفتح بوابة فلوس على نقلة مش مدفوعة (fail-open). الاختلاف بيتسجل (`camt_mismatch` بالمبلغين)
  //   والبوابة بتمشي على رقم الليدجر بس (fail-closed).
  const _rowCollected = num(o.collected != null ? o.collected : o.camt);
  if (Math.abs(_rowCollected - num(paid.collected)) > 0.009) {
    const _d = { camt: r2(_rowCollected), ledger: r2(num(paid.collected)), diff: r2(_rowCollected - num(paid.collected)) };
    try { D.audit('system', 'camt_mismatch', 'operations', String(opCode), _d); }
    catch (e) { try { require('./auditfail').write({ action: 'camt_mismatch', entity: 'operations', entity_id: String(opCode), detail: _d }, e); } catch (x) { } }
  }
  const paidAll = paid;
  const req = requiredMove(comp, opCode);
  // MERGE-SAFE-FINITE (٢٨ ديسمبر ٢٠٢٦): أي رقم مش منتهي (NaN/undefined) من حساب العربون أو المتحصل
  // = «مش عارف» ⇒ مقفول برسالة الحساب (COMPUTE_FAILED)، **مش** رسالة «ناقص ديبوزيت» ولا قفل دايم.
  // السبب: تغيير في `paysched.pcts()` أو `requiredMove` مع دمج فروع كان بيخلّي required=NaN،
  // وكل مقارنة مع NaN بتبقى false ⇒ النقلة تتقفل للأبد برسالة عربون غلط.
  if (!Number.isFinite(Number(req)) || !Number.isFinite(Number(paidAll.collected))) {
    return { ok: false, why: 'COMPUTE_FAILED', mode: m, error: 'required/collected غير منتهي', required: req, collected: paidAll.collected, cur: K.curOf(o.c_cur), client_class: cls };
  }
  const missing = r2(Math.max(0, req - paidAll.collected));
  return {
    ok: missing <= 0.009, mode: m, cur: K.curOf(o.c_cur), pct: PS.pcts()[0], deposit_pct: PS.pcts()[0], client_class: cls,
    required: req, collected: paidAll.collected, missing, base,
  };
}
// حارس مرحلة «تحرك للتحميل» (٥): بيرمي 400 في وضع block، وبيسجل في warn.
// UJ-MOVE-GATE-ONE: نداء واحد مشترك — بيتنادى من مسار الإدارة (stages.js) ومن مسار السائق (driver.js).
function guardMove(opCode, u, input, comp) {
  const m = moveMode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  const r = checkMove(opCode, comp);
  if (r.ok) return r;
  // نقلة ملغاة: مفيش تحرك أصلًا، والحارس اللي بيمنعها هو حارس الحالة — مفيش داعي نرمي «ناقص ديبوزيت».
  if (r.why === 'CANCELED') return { ok: true, why: 'CANCELED', mode: m, note: 'النقلة ملغاة — مفيش تحرك عليها.' };
  const who = (u && (u.name || u.username)) || 'system';
  // أمر-٢٧٧ (قرار محمد): الاستثناء صلاحية مستقلة على الحساب — مش حق تلقائي لأي دور.
  // كان: مدير النظام + مسؤول مالي. بقى: صف منحة صريح بيد المالك لشخص بالاسم + سبب مكتوب.
  let _go = { ok: false, allowed: false };
  try { _go = require('./gateoverride').decide(u, input, opCode, r); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:309' }); _go = { ok: false, allowed: false }; }
  if (_go.ok) {
    try { if (typeof _go.log === 'function') _go.log(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:311' }); }
    return Object.assign({ override: true }, r);
  }
  if (m === 'warn') {
    // نفس القاعدة: تحذير «النقلة اتحركت قبل التحصيل» مايتبلعش لو فشلت كتابته.
    try { D.audit(who, 'move_pay_gate_warn', 'operations', opCode, { required: r.required || 0, collected: r.collected || 0, missing: r.missing || 0, cur: r.cur || '', role: (u && u.role) || null, why_code: r.why || null }); }
    catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'paygate.js:317' }); try { require('./auditfail').write({ action: 'move_pay_gate_warn', entity: 'operations', entity_id: opCode, username: who, detail: { missing: r.missing || 0 } }, e); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'paygate.js:317' });} }
    return Object.assign({ warn: true }, r);
  }
  const fmt = (v) => Number(v || 0).toLocaleString('en-US');
  let msg;
  if (r.why === 'NO_OP') msg = 'مش قادر أقرا النقلة ' + opCode + ' — البوابة مقفولة لحد ما البيانات تتقرا صح.';
  else if (r.why === 'CANCELED') msg = 'النقلة ' + opCode + ' ملغاة — مفيش تحرك عليها.';
  else if (r.why === 'NO_PRICE') msg = 'مفيش تحرك لنقلة من غير سعر: سعر العميل على النقلة ' + opCode + ' مش محسوب — سجّل الريت/الكمية الأول.';
  else if (r.why === 'COMPUTE_FAILED') msg = 'حساب النقلة وقع — بوابة التحرك مقفولة لحد ما الحساب يرجع (مش بنفتح على العميان).';
  else if (r.why === 'PAYTERMS_ACCEPT_MISSING') msg = 'الشركة/الوكيل مايعدّوش من غير قبول شروط الدفع: النقلة ' + opCode + ' مفيش عليها قبول مسجّل باسم المالك. سجّل القبول (اسم اللي قبل + وقت) وبعدها التحميل يعدّي — أو حوّل العميل فردي بعربون.';
  else msg = 'مفيش تحرك للتحميل قبل ديبوزيت الحجز: العربون (' + r.pct + '%) = ' + fmt(r.required) + ' ' + r.cur +
    '، والمتحصل المعتمد على النقلة ' + fmt(r.collected) + ' ' + r.cur + ' — ناقص ' + fmt(r.missing) + ' ' + r.cur + '. ' +
    'سجّل التحصيل من شاشة الحسابات، أو استخدم استثناء البوابة بسبب مكتوب من صاحب الصلاحية' +
    (_go && _go.allowed ? ' — والصلاحية موجودة على حسابك، ناقص بس سبب مكتوب (٥ حروف).' : '.');
  const e = new Error(msg);
  e.status = 409; e.code = 'MOVE_PAY_GATE'; e.gate = { why: r.why || null, required: r.required || 0, collected: r.collected || 0, missing: r.missing || 0, cur: r.cur || '' };
  throw e;
}
// حالة البوابة للأسبوع التجريبي: الوضع + عدّاد التحذيرات والاستثناءات + آخر الصفوف
function status() {
  const since = new Date(Date.now() - 7 * 24 * 3600e3).toISOString();
  const n = (sql, args) => { try { const r = D.db.prepare(sql).get.apply(D.db.prepare(sql), args || []); return Number(r && r.n) || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:337' }); return 0; } };
  const rows = (sql, args) => { try { const st = D.db.prepare(sql); return st.all.apply(st, args || []); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'paygate.js:338' }); return []; } };
  return {
    mode: mode(),
    move_mode: moveMode(),
    pcts: PS.pcts(),
    threshold_pct: PS.pcts()[0] + PS.pcts()[1],
    warns_7d: n("SELECT COUNT(*) n FROM audit WHERE action='load_pay_gate_warn' AND at>=?", [since]),
    move_warns_7d: n("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_warn' AND at>=?", [since]),
    move_overrides_7d: n("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_override' AND at>=?", [since]),
    overrides_7d: n("SELECT COUNT(*) n FROM audit WHERE action='load_pay_gate_override' AND at>=?", [since]),
    last: rows("SELECT at, \"user\", action, code, detail FROM audit WHERE action IN ('load_pay_gate_warn','load_pay_gate_override') ORDER BY id DESC LIMIT 15", []),
  };
}

async function route({ res, req, p, method, u, send, forbid, nf, readBody }) {
  if (!p || p[0] !== 'pay-gate') return false;
  const FIN = ['admin', 'executive', 'accountant', 'fin_mgr'];
  if (method === 'GET' && p[1] === 'status') {
    if (!u || !FIN.includes(u.role)) throw forbid('حالة بوابة الدفع للمالية والإدارة بس');
    return send(res, 200, status()), true;
  }
  if (method === 'GET' && p[1] === 'move-check' && p[2]) {
    if (!u || !FIN.includes(u.role)) throw forbid('فحص بوابة التحرك للمالية والإدارة بس');
    return send(res, 200, checkMove(decodeURIComponent(p[2]), K.computeAll())), true;
  }
  if (method === 'GET' && p[1] === 'check' && p[2]) {
    if (!u || !FIN.includes(u.role)) throw forbid('فحص بوابة الدفع للمالية والإدارة بس');
    return send(res, 200, check(decodeURIComponent(p[2]), K.computeAll())), true;
  }
  // PAYGATE-INDIVIDUAL-ONLY (2701): تسجيل قبول شروط الدفع للشركة/الوكيل — الحقل اللي البوابة بتقراه.
  if (method === 'POST' && p[1] === 'accept' && p[2]) {
    const OKR = ['admin', 'executive', 'operations', 'ops_mgr', 'sales', 'sales_mgr', 'accountant', 'fin_mgr'];
    if (!u || !OKR.includes(u.role)) throw forbid('تسجيل قبول شروط الدفع من صلاحية المكتب');
    if (typeof readBody !== 'function') throw forbid('قراءة جسم الطلب مش متاحة على المسار ده');
    const b = await readBody(req, 4096);
    return send(res, 200, { ok: true, accept: require('./paytermsaccept').accept(decodeURIComponent(p[2]), u, b) }), true;
  }
  throw nf();
}

module.exports = { clientTotalDue, moneyBreakdown, mode, moveMode, check, checkMove, guard, guardMove, paidFor, required, requiredMove, clientCollectionDue, status, route, MODES, KEY, MOVE_KEY, DEF_MODE };
