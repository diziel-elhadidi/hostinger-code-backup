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

// المفتاح: صحيح/1/'on'/'1' = مفعّل. أي حاجة تانية أو غياب = مطفي.
function on(settings) {
  const s = settings || {};
  const v = s.money_owner_confirm;
  return v === true || v === 1 || v === 'on' || v === '1';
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

// بيرمي bad() لو الحركة محتاجة تأكيد مالك ولسه ما اتأكدتش. بيرجّع {skipped} لو المفتاح مطفي.
function check({ entity, code, amount, cur, requester, party, operation, user, bad, NT }) {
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
    if (ids.length && NT && typeof NT.safe === 'function') NT.safe(() => NT.notify(ids, { title: m.title, body: m.lines.join(' · '), tag: entity + ':' + code }));
  } catch (e) { /* الإشعار مش شرط للتحقق — الطلب متسجل في money_confirms */ }
  const why = v.reason === 'owner_required' ? 'كل حركة إنفاق محتاجة اعتماد المالك (قرار محمد ١٨ ديسمبر)'
    : v.reason === 'unknown_requester' ? 'منشئ الحركة مش معروف'
      : 'المبلغ فوق سقف التأكيد ' + Number(v.threshold || 0).toLocaleString('en-US');
  throw bad('الحركة دي محتاجة تأكيد المالك قبل الاعتماد (' + why + '). اتسجل طلب تأكيد واتبلغ المالك.');
}

module.exports = { on, check, gate };
