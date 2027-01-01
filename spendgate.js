'use strict';
// spendgate.js — ١٨ ديسمبر ٢٠٢٦ (بند ٤٥٢: «مفيش إنفاق بدون المالك»)
//
// حارس واحد للمصروفات والعهد والعجز: الحركة اللي فوق سقف التأكيد أو على حساب بنكي جديد
// بتتحجز لحد تأكيد المالك، والباقي بيمشي زي النهاردة بالحرف.
//
// القاعدة نفسها في moneyconfirm.js، والصفوف في ownerconfirm.js — الملف ده بس بيوصّلهم
// بمسارات الإنفاق ويبعت إشعار المالك (سطرين: المبلغ والجهة، والسبب).
//
// **مطفي افتراضيًا**: المفتاح settings.money_owner_confirm. من غيره = صفر تغيير في السلوك،
// وده اللي بيسمح بالنشر قبل التفعيل (قرار الأب ١٧ ديسمبر).

const D = require('./db');
const OC = require('./ownerconfirm');

// 2026-12-18 (قرار محمد: أي ثغرة مالية تُقفل فورًا): مفعّل افتراضيًا.
// الإقفال بإرادة صريحة فقط: false أو 0 أو '0' أو 'off'. الغياب = مفعّل.
function on(settings) {
  const s = settings || {};
  const v = s.money_owner_confirm;
  if (v === false || v === 0 || v === '0' || String(v).trim().toLowerCase() === 'off') return false;
  return true;
}

function ownerIds() {
  try { return D.db.prepare("SELECT id FROM users WHERE active=1 AND role='admin'").all().map((r) => r.id); } catch (e) { return []; }
}

function gate() {
  return OC({
    db: D.db,
    audit: (u, a, e, id, x) => D.audit(u, a, e, id, x),
    roles: require('./moneyroles').APPROVE,
    settings: () => (typeof D.getSettings === 'function' ? (D.getSettings() || {}) : {}),
    now: () => D.now(),
  });
}

// بند ٤٥٢ — ملاحظة وكيل مسار الفلوس (١٨ ديسمبر): فحص التأكيد بيجاوب «هل المالك أكّد؟» ومش بيجاوب
// «هل المبلغ صح؟». التاني بيتحكم بقفل حق صاحب العربية (ownerlock.guardPayout): مفيش صرف على نقلة
// قبل ما حقها يتقفل، ومفيش صرف أكبر من المقفول مع حساب اللي اتصرف قبله.
//
// بيتنادى بس لما المستدعي يطلبها صريح (payout: true) ويبعت operation — المستدعي هو اللي يعرف إن
// الحركة دي فلوس بتطلع لصاحب العربية. وبيشتغل قبل مفتاح money_owner_confirm، لأن القفل تصحيح
// مبلغ مش فلاج تجربة: مينفعش يفضل مطفي لحد ما المفتاح يتفعّل.
// لو ownerlock لسه مش على الفرع بيرجّع skipped — مفيش تعطيل لمسار شغال بسب موديول ناقص.
// ٢٦ ديسمبر ٢٠٢٦ (SPENDGATE-409): الحارس ده مش «طلب ناقص» (٤٠٠) — ده تعارض مع حالة الصرف (٤٠٩)،
// زي بوابة الائتمان (CREDIT_GATE_UNREADABLE). الكود بيحط ٤٠٩ بنفسه مهما كان الـbad اللي المستدعي ممرّره،
// لأن مسارات الصرف بتمرر bad = ٤٠٠ وده كان بيخلّي الرفض يطلع ٤٠٠.
function guardEntitlement({ entity, code, amount, operation, user, bad, alreadyPaid }) {
  if (!operation) return { skipped: true, why: 'NO_OPERATION' };
  const deny = (msg, why) => {
    let e = null;
    try { e = (typeof bad === 'function') ? bad(msg) : null; } catch (x) { e = null; }
    if (!e || typeof e !== 'object') e = new Error(msg);
    e.status = 409; e.code = 'OWNERLOCK_' + String(why || 'BLOCKED');
    return e;
  };
  // موديول ناقص = الحارس مش موجود = مفيش صرف (كان skipped = الصرف بيعدّي)
  let OL; try { OL = require('./ownerlock'); } catch (e) { throw deny('حارس حق صاحب العربية مش محمّل (ownerlock) — الصرف متوقف لحد ما الحارس يرجع.', 'UNREADABLE'); }
  if (!OL || typeof OL.guardPayout !== 'function') throw deny('حارس حق صاحب العربية مش متاح (guardPayout) — الصرف متوقف.', 'NO_GUARD');
  let _r;
  try { _r = OL.guardPayout(String(operation), amount, user, {}, Number(alreadyPaid) || 0); }
  catch (e) { throw deny(String((e && e.message) || 'الصرف مرفوض: حق صاحب العربية مش مقفول أو المبلغ أكبر من المقفول.'), 'DENIED'); }
  // الحارس مارجّعش نتيجة = مش معروف إن الصرف مسموح = مفيش صرف (كان `|| { ok: true }` = الصرف بيعدّي)
  if (!_r || _r.ok !== true) throw deny((_r && (_r.msg || _r.message || _r.why)) || 'حارس حق صاحب العربية مارجّعش نتيجة — الصرف متوقف.', 'NOT_OK');
  return _r;
}

// بيرمي bad() لو الحركة محتاجة تأكيد مالك ولسه ما اتأكدتش. بيرجّع {skipped} لو المفتاح مطفي.
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد «نفذ»): سقف اعتماد المصاريف.
//   المصدر الوحيد للرقم: meta.DEFAULT_SETTINGS.expense_approval_cap (٥٠٠٠).
//   تجاوز العربية: trucks.expense_cap لو مسجّل. فوق السقف ⇒ **اعتماد أعلى**، مش رفض.
function expenseCap(operation) {
  try {
    if (operation) {
      const op = D.getRow('operations', String(operation)) || {};
      const truck = String(op.truck || '').trim();
      if (truck) {
        const t = D.getRow('trucks', truck) || {};
        const own = +(t.expense_cap);
        if (Number.isFinite(own) && own > 0) return own;
      }
    }
  } catch (e) { /* قراءة العربية مش شرط — بنرجع للسقف العام */ }
  try {
    const v = +((D.getSettings() || {}).expense_approval_cap);
    if (Number.isFinite(v) && v > 0) return v;
  } catch (e) { /* ignore */ }
  try { return +require('./meta').DEFAULT_SETTINGS.expense_approval_cap || 5000; } catch (e) { return 5000; }
}

function check({ entity, code, amount, cur, requester, party, operation, user, bad, NT, payout, alreadyPaid }) {
  if (payout === true) guardEntitlement({ entity: entity, code: code, amount: amount, operation: operation, user: user, bad: bad, alreadyPaid: alreadyPaid });
  // سقف اعتماد المصاريف **قبل** مفتاح التأكيد: السقف شغال دايمًا، مش مربوط بمفتاح money_owner_confirm.
  if (entity === 'expenses') {
    const cap = expenseCap(operation);
    if (+amount > cap) {
      const g0 = gate();
      if (g0.isConfirmed(entity, code)) return { needed: true, confirmed: true };
      g0.request({ entity: entity, entityId: code, amount: amount, cur: cur || 'EGP', reason: 'expense_over_cap', requester: requester || null });
      throw bad('المصروف ' + Number(amount || 0).toLocaleString('en-US') + ' فوق سقف الاعتماد ' + Number(cap).toLocaleString('en-US') + ' — محتاج اعتماد أعلى، والصف فاضل بانتظار الاعتماد.');
    }
  }
  if (!on(typeof D.getSettings === 'function' ? (D.getSettings() || {}) : {})) return { skipped: true };
  const g = gate();
  const v = g.evaluate({ amount: amount, requester: requester || null, entity: entity });
  if (!v.needed) return { needed: false };
  if (g.isConfirmed(entity, code)) return { needed: true, confirmed: true };
  // المنشئ الأصلي للحركة هو «الطالب» — مش المعتمد. لو حطينا المعتمد هنا، المالك مش هيقدر يأكد
  // (mayConfirm بيرفض تأكيد اللي طلب). اتصلحت بعد ما الاختبار كشفها.
  g.request({ entity: entity, entityId: code, amount: amount, cur: cur || 'EGP', reason: v.reason, requester: requester || null });
  try {
    const m = g.notice({ amount: amount, cur: cur || 'EGP', party: party || null, operation: operation || null, reason: v.reason, threshold: v.threshold });
    const ids = ownerIds();
    if (ids.length && NT && typeof NT.safe === 'function') NT.safe(() => NT.notify(ids, { title: m.title, body: m.lines.join(' · '), tag: 'spend-' + entity + ':' + code , type: 'account', url: '/staff/#/expenses'}));   // بادئة spend: مفتاح أولوية الإشعار (UJ-NT-03)
  } catch (e) { /* الإشعار مش شرط للتحقق — الطلب متسجل في money_confirms */ }
  const why = v.reason === 'above_tier_ceiling' ? 'المبلغ فوق سقف الشريحة العليا (' + Number(v.threshold || 0).toLocaleString('en-US') + ' جنيه) — يلزمه توقيع ثانٍ'
    : v.reason === 'unknown_requester' ? 'منشئ الحركة مش معروف'
      : 'المبلغ فوق سقف التأكيد ' + Number(v.threshold || 0).toLocaleString('en-US');
  throw bad('الحركة دي محتاجة تأكيد تانٍ قبل الاعتماد (' + why + '). اتسجل طلب تأكيد واتبلغ المالك.');
}

// 2026-12-18: قرار «سداد المورد محتاج اعتماد» في دالة مستقلة عشان يتختبر لوحده
function supplierPayNeedsReview(settings, amount) {
  const S = settings || {};
  if (!on(S)) return false;
  const thr = Number(require('./moneyconfirm').thresholdOf(S));
  const amt = Number(amount);
  return Number.isFinite(amt) && Number.isFinite(thr) && amt >= thr;
}

module.exports = { on, check, gate, guardEntitlement, supplierPayNeedsReview };
