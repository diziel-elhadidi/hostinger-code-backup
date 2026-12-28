'use strict';
// ============================================================================
// gates.js — بوابات GATES كدوال نقية (ورقة ٢٨ ديسمبر ٢٠٢٦)
//
// القاعدة الحاكمة: كل بوابة قرار واحد، مدخلها الرحلة/الطلب، ومخرجها
// `{ ok, code, message_ar, message_en }` — من غير أي مقارنة نص عربي هنا.
// الحالة بتتحوّل لمفتاح واحد عبر `statuskeys.resolveStatusKey`، وأي حالة غير معروفة
// = ممنوع (فشل مغلق) مع كود `UNKNOWN_STATUS`.
//
// رسائل العميل: تقول ليه وإيه اللي يعمله وبس. مفيش سعر عربية ولا تأمين ولا تليفون سواق.
// ============================================================================
const SK = require('./statuskeys');

const MSG = {
  // GATES-187 — الموافقة على التسوية
  OK_APPROVE: { ar: 'تقدر توافق على التسوية.', en: 'You can approve the settlement.' },
  NOT_DELIVERED: { ar: 'لا يمكن الموافقة على التسوية قبل تسليم الشحنة.', en: 'You can’t approve the settlement before the shipment is delivered.' },
  POD_MISSING: { ar: 'مفيش إثبات تسليم مكتمل على الشحنة. تواصل مع خدمة العملاء.', en: 'The shipment has no complete delivery record. Please contact customer service.' },
  CANCELLED: { ar: 'الرحلة ملغاة، فمفيش تسوية.', en: 'The trip is cancelled, so there is no settlement.' },
  ALREADY_SETTLED: { ar: 'التسوية مقفولة بالفعل.', en: 'The settlement is already closed.' },
  UNKNOWN_STATUS: { ar: 'حالة الشحنة غير معروفة — الطلب موقوف للمراجعة. تواصل مع خدمة العملاء.', en: 'The shipment status is unknown — the request is on hold for review. Please contact customer service.' },
  // GATES-196 — إقفال التسوية
  OK_CLOSE: { ar: 'التسوية تقدر تتقفل.', en: 'The settlement can be closed.' },
  NOT_APPROVED: { ar: 'التسوية ما اتاعتمدتش لسه.', en: 'The settlement is not approved yet.' },
  DISPUTE_OPEN: { ar: 'فيه اعتراض مفتوح على التسوية — يتقفل الأول.', en: 'There is an open dispute on the settlement — it has to be resolved first.' },
  PENDING_REMAINDER: { ar: 'فيه باقي مستحق على التسوية — مستني قرار الشركة.', en: 'An amount is still due on the settlement — awaiting the company’s decision.' },
};

function decision(base, ok, code, extra) {
  const m = MSG[code] || { ar: '', en: '' };
  return Object.assign({ op: null, key: null, known: true }, base || {}, { ok: ok, code: code, message_ar: m.ar, message_en: m.en }, extra || {});
}
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const isCancelled = (k) => k === 'cancelled' || k === 'void';

// ---------- GATES-187: الموافقة على التسوية ----------
// مسموح لما مفتاح الرحلة `delivered`، وكمان فيه إثبات تسليم بالوزن أو الكمية المستلمة.
function canApproveSettlement(op, delivery) {
  const o = op || {};
  const k = SK.resolveStatusKey(o.status);
  const d = delivery || { pod: num(o._pod) > 0, qty: o.qty, weight: o.weight_kg };
  const base = { op: o.code || null, key: k.key, known: k.known };
  if (!k.known) return decision(base, false, 'UNKNOWN_STATUS');
  if (isCancelled(k.key)) return decision(base, false, 'CANCELLED');
  if (k.key === 'closed') return decision(base, false, 'ALREADY_SETTLED');
  if (k.key !== 'delivered') return decision(base, false, 'NOT_DELIVERED');
  const pod = d.pod === true;
  const qty = num(d.qty), weight = num(d.weight);
  if (!pod || !(qty > 0 || weight > 0)) return decision(base, false, 'POD_MISSING', { pod: pod, qty: qty, weight: weight });
  return decision(base, true, 'OK_APPROVE', { pod: pod, qty: qty, weight: weight });
}

// ---------- GATES-196: إقفال التسوية ----------
// مسموح لما الاعتماد مفتاحه `approved`، والرحلة `delivered`، ومفيش نزاع مفتوح، والباقي صفر.
// فيه باقي بلا جدول أقساط معتمد = **حدّي**: البوابة بتقفل (ممنوع) ومستنية قرار محمد (سؤال ٢).
function canCloseSettlement(settlement, op) {
  const s = settlement || {};
  const o = op || s.op || {};
  const k = SK.resolveStatusKey(o.status);
  const a = SK.resolveStatusKey(s.approved === true ? 'approved' : s.approved === false ? '' : s.approved);
  const base = { op: o.code || s.op_code || null, key: k.key, known: k.known, approved_key: a.key, approved_known: a.known };
  if (!k.known || (s.approved != null && !a.known)) return decision(base, false, 'UNKNOWN_STATUS');
  if (isCancelled(k.key)) return decision(base, false, 'CANCELLED');
  if (k.key !== 'delivered') return decision(base, false, 'NOT_DELIVERED');
  if (a.key !== 'approved') return decision(base, false, 'NOT_APPROVED');
  if (s.dispute_open === true) return decision(base, false, 'DISPUTE_OPEN');
  const rem = num(s.remainder);
  if (rem > 0.009 && s.installment_plan_approved !== true) return decision(base, false, 'PENDING_REMAINDER', { remainder: rem });
  return decision(base, true, 'OK_CLOSE', { remainder: rem });
}

module.exports = { canApproveSettlement, canCloseSettlement, MSG };
