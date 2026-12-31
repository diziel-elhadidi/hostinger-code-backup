'use strict';
// delivergate.js — بوابة التسليم (سيناريو ٤ من «نقلات الإثبات»، قرار محمد ٢٢ ديسمبر ٢٠٢٦)
// «فرد مادفعش الباقي عند التفريغ: البضاعة ماتتسلمش لحد ما الحساب يتقفل».
// قبل: مرحلة ١٣ (تم التسليم) مالهاش أي بوابة — البضاعة تتسلم والحساب لسه مفتوح.
// الشركة بشروط آجل مابتتقفلش: الآجل معلومة مش منع (سيناريو ٥).
// المتحصّل = نفس تعريف paygate الواحد (قيود «تحصيل من عميل» المعتمدة على النقلة).
// الوضع من الإعداد deliver_pay_gate_mode: block (يمنع — الافتراضي) / warn (يسجل) / off.
// الاستثناء: مسؤول مالي + سبب مكتوب ٥ حروف على الأقل، وبيتسجل في audit باسمه.
// db وcompute بيتحملوا وقت الاستخدام — عشان الموديول يفضل قابل للاختبار من غير قاعدة

const MODES = ['warn', 'block', 'off'];
const KEY = 'deliver_pay_gate_mode';
const DEF_MODE = 'block';
const CREDIT_TERMS = ['credit', 'آجل'];
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const fmt = (v) => Number(v || 0).toLocaleString('en-US');

function mode() {
  let v = '';
  try { v = String((require('./db').getSettings() || {})[KEY] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env.DELIVER_PAY_GATE_MODE || '').trim().toLowerCase();
  return MODES.includes(v) ? v : DEF_MODE;
}

function compOf(deps) {
  if (deps && deps.comp) return deps.comp;
  return require('./compute').computeAll();
}
function paidOf(comp, opCode, deps) {
  if (deps && typeof deps.paidFor === 'function') return deps.paidFor(comp, opCode);
  return require('./paygate').paidFor(comp, opCode);
}

// بيرجّع { ok, why, due, collected, missing, cur, terms, message }
function check(opCode, comp, deps) {
  const out = { ok: true, why: null, due: null, collected: null, missing: null, cur: 'جنيه', terms: null, message: null };
  const o = comp && comp.maps && comp.maps.ops ? comp.maps.ops.get(String(opCode || '')) : null;
  if (!o) { out.ok = false; out.why = 'NO_OP'; out.message = 'مش قادر أقرا النقلة ' + opCode + ' — بوابة التسليم مقفولة.'; return out; }
  if (require('./statuskeys').isCanceled(o.status)) { out.ok = false; out.why = 'CANCELED'; out.message = 'النقلة ' + opCode + ' ملغاة.'; return out; }
  out.cur = String(o.c_cur || 'جنيه');
  // شروط الدفع مش على النقلة — على العرض (offers.pay_terms). النقلة ممكن يكون عندها نسخة، وإلا نقراها من العرض.
  const off = o.offer && comp && comp.maps && comp.maps.off ? comp.maps.off.get(String(o.offer)) : null;
  const terms = String(o.pay_terms || (off && off.pay_terms) || '').trim().toLowerCase();
  out.terms = terms || null;
  // آجل بيتقرا من خريطة payterms — مش من بادئة نص (كان credit* · آجل* بالحرف)
  // قرار محمد ٢٢ ديسمبر (الآجل معلومة مش منع) + قرار ١٩ ديسمبر (الفرد يدفع):
  // الآجل بيفتح التسليم للشركة/المصنع/المورد بس. فرد أو فئة فاضية أو مقاول:
  // «آجل» نص على العرض مش سياسة ائتمان معتمدة ⇒ البوابة تفضل تقيس التحصيل (مقفولة).
  // ٣١ ديسمبر ٢٠٢٦ (DELIVER-GATE): كان الاستثناء بيتقرا من **عمود النقلة** بس (`o.c_class`)، والعمود ده
  //   فاضي على النقلات الحقيقية (الفئة بتتسجل على الطرف). فالاستثناء كان موجود في الكود ومابيشتغلش أبدًا،
  //   وكل عميل آجل كان بيتقفل بـBALANCE_OPEN. بقى يقرا الفئة: النقلة ← الطرف.
  const cls0 = String(o.c_class || (() => {
    try { const par = comp && comp.maps && comp.maps.par; const p = par && par.get ? par.get(String(o.client || '')) : null; return (p && (p.client_class || p.type)) || ''; } catch (e) { return ''; }
  })() || '').trim();
  if (require('./payterms').isCredit(terms)) {
    // الآجل معلومة مش منع (قرار محمد ٢٢ ديسمبر). الاستثناء الوحيد الباقي: **فرد** مكتوب عليه آجل —
    //   قرار ١٩ ديسمبر «الفرد يدفع» لسه قايم، والآجل عليه نص مش سياسة ائتمان. أي فئة تانية أو فاضية ⇒ يعدّي.
    if (cls0 !== 'فرد') { out.why = 'CREDIT_TERMS'; out.client_class = cls0 || null; return out; }
    out.credit_text_only = true;
    out.client_class = cls0;
  }
  // DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS (٣٠/١٢/٢٠٢٦): نفس دالة المستحق الواحدة في paygate (cinv، ولو مفيش فاتورة سعر النقلة + الإداري)
  // DELIVERY-GATE-ON-PRICE (٣٠/١٢/٢٠٢٦، قرار محمد عبر main): بوابة التسليم بتقارن على **سعر العميل المتفق عليه** (price)،
  //   مش على cinv. الرسم الإداري ٣٪ (٦٤٥) هامش ديزل مش بند بيدفعه العميل عند التسليم — بيتحصل في مرحلة ١٤ (تحصيل).
  const due = r2(num(o.client_price) || require('./paygate').clientTotalDue(o));
  out.due = due;
  if (!(due > 0)) { out.why = 'NO_PRICE'; out.message = 'سعر العميل مش محسوب على النقلة — مفيش مبلغ نقفله.'; return out; }
  let paid = null;
  try { const p = paidOf(comp, opCode, deps); paid = r2(p && p.collected); } catch (e) { paid = null; }
  if (paid == null || !Number.isFinite(paid)) { out.ok = false; out.why = 'PAID_UNKNOWN'; out.message = 'مش قادر أحدد المتحصّل من العميل على النقلة — بوابة التسليم مقفولة.'; return out; }
  out.collected = paid;
  out.missing = r2(Math.max(0, due - paid));
  if (out.missing > 0.009) {
    out.ok = false; out.why = 'BALANCE_OPEN';
    out.message = 'البضاعة ماتتسلمش والحساب مفتوح: المطلوب على العميل ' + fmt(due) + ' ' + out.cur +
      '، والمتحصّل المعتمد ' + fmt(paid) + ' ' + out.cur + ' — ناقص ' + fmt(out.missing) + ' ' + out.cur + '.';
    return out;
  }
  return out;
}

// الحارس اللي بيتنادى من مسار المراحل. بيرمي bad(message) عند المنع.
function guard(opCode, u, input, deps) {
  const m = mode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  let comp;
  try { comp = compOf(deps); } catch (e) { comp = null; }
  if (!comp) {
    if (m === 'warn') return { ok: true, warn: true, why: 'COMPUTE_FAILED', mode: m };
    const e = new Error('حساب النقلة وقع — بوابة التسليم مقفولة لحد ما الحساب يرجع.');
    e.status = 400; e.code = 'DELIVER_GATE';
    throw e;
  }
  const r = check(opCode, comp, deps);
  if (r.ok) return Object.assign({ mode: m }, r);
  const who = (u && (u.name || u.username)) || 'system';
  const why = String((input && (input.deliver_override || input.override_reason)) || '').trim().slice(0, 300);
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (boss && why.length >= 5) {
    try { require('./db').audit(who, 'deliver_pay_gate_override', 'operations', opCode, { due: r.due, collected: r.collected, missing: r.missing, cur: r.cur, reason: why }); } catch (e) { }
    return Object.assign({ mode: m, override: true }, r);
  }
  if (m === 'warn') {
    try { require('./db').audit(who, 'deliver_pay_gate_warn', 'operations', opCode, { due: r.due, collected: r.collected, missing: r.missing, cur: r.cur, why: r.why, role: (u && u.role) || null }); } catch (e) { }
    return Object.assign({ mode: m, warn: true }, r);
  }
  const e = new Error(r.message + ' سجّل التحصيل من شاشة الحسابات، أو استثناء بسبب مكتوب من مسؤول مالي.');
  e.status = 400; e.code = 'DELIVER_GATE'; e.gate = r;
  throw e;
}

module.exports = { check, guard, mode, KEY, DEF_MODE, CREDIT_TERMS };
