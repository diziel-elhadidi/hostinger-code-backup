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

// POD-MISSING-TWO-SOURCES (٣٠/١٢/٢٠٢٦): تعريف واحد لإثبات التسليم المكتمل — **صورة POD + توقيع المستلم**.
//   كان بيتحقق في بوابة العميل بس (settle-ok)، بينما ١٣ عند السواق و١٥ عند المكتب بيعدّوا من غيره.
//   كل اللي بيسأل «فيه إثبات تسليم؟» بينادي الدالة دي، مفيش شرط مكتوب مرتين.
function hasCompletePod(opCode) {
  const code = String(opCode || '');
  if (!code) return false;
  let pod = false, sig = false;
  try { const PP = require('./payproof'); pod = !!PP.hasPod(code); sig = !!(PP.receiverSig && PP.receiverSig(code)); } catch (e) { pod = false; sig = false; }
  if (pod && sig) return true;
  // SETTLE-REJECTS-ALREADY-CLOSED-TRIP (٣٠/١٢/٢٠٢٦): البوابة متكسرش داتا قديمة. نقلة اتسجل عليها «تم التسليم»
  //   قبل التشديد (POD موجود بس توقيع المستلم مش مسجل) بتعدّي — والشرط الكامل يبقى إلزامي من دلوقتي ورايح.
  if (pod) {
    try { if (require('./stages').has(code, 13)) return true; } catch (e) { }
  }
  return false;
}
const POD_MSG = 'مفيش إثبات تسليم مكتمل: لازم صورة إثبات التسليم (POD) **و** توقيع المستلم على البوليصة. ارفع الاتنين وبعدها سجّل.';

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


// ---------- GATES-188 / 194 / 197: المسندات التلاتة (متخلطهمش) ----------
// ١٨٨ و١٩٤: أي رحلة مفتاحها مش cancelled — بما فيها المسلّمة والمقفولة.
function hasNonCancelledTrip(trips) {
  const list = Array.isArray(trips) ? trips : [];
  return list.some((t) => { const k = SK.resolveStatusKey(t && t.status); return !k.known || !isCancelled(k.key); });
}
// ١٨٨: مفتوحة = مش cancelled ومش delivered ومش closed. أي حالة غير معروفة = مفتوحة (فشل مغلق).
function hasOpenTrip(trips) {
  const list = Array.isArray(trips) ? trips : [];
  return list.some((t) => {
    const k = SK.resolveStatusKey(t && t.status);
    if (!k.known) return true;
    return !(isCancelled(k.key) || k.key === 'delivered' || k.key === 'closed');
  });
}
// ١٩٧: بدأت = عدّت مرحلة البداية (بدأ التحميل أو التحرك أو أبعد). أي حالة غير معروفة = بدأت (فشل مغلق).
const STARTED_KEYS = ['loaded', 'on_way', 'delivered', 'closed'];
function hasStartedTrip(trips) {
  const list = Array.isArray(trips) ? trips : [];
  return list.some((t) => { const k = SK.resolveStatusKey(t && t.status); return !k.known || STARTED_KEYS.indexOf(k.key) >= 0; });
}

// ---------- GATES-195: حق العميل في الإلغاء ----------
// مسموح لمفاتيح submitted / under_review / priced / approved بشرط مفيش رحلة بدأت ولا مسلّمة.
// ممنوع في cancelled/rejected/closed (ALREADY_CLOSED) · رحلة بدأت (TRIP_STARTED) · رحلة مسلّمة (TRIP_DELIVERED).
// «تم الاتفاق» بلا رحلة: القاعدة الحالية في البوابة بتسجّل الطلب وتبعته للتشغيل (طلب إلغاء بعد الاتفاق)
// — مش إلغاء مباشر. البوابة بترجّع AGREEMENT_REVIEW عشان الراوت يكمّل نفس السلوك، والقرار النهائي لمحمد.
const CANCEL_MSG = {
  OK: { ar: 'تقدر تلغي الطلب.', en: 'You can cancel the order.' },
  ALREADY_CLOSED: { ar: 'هذا الطلب مقفل بالفعل.', en: 'This order is already closed.' },
  TRIP_STARTED: { ar: 'لا يمكن إلغاء الطلب بعد بدء التنفيذ. تواصل مع خدمة العملاء.', en: 'You can’t cancel the order after execution has started. Please contact customer service.' },
  TRIP_DELIVERED: { ar: 'الشحنة اتسلّمت — الإلغاء مش متاح. تواصل مع خدمة العملاء لمطالبة.', en: 'The shipment was delivered — cancellation isn’t available. Please contact customer service to raise a claim.' },
  AGREEMENT_REVIEW: { ar: 'هذا الطلب وصل إلى مرحلة الاتفاق، فلا يُلغى من التطبيق. سجلنا طلبك وأرسلناه للتشغيل.', en: 'This order has reached the agreement stage, so it can’t be cancelled from the app. We recorded your request and sent it to operations.' },
  UNKNOWN_STATUS: { ar: 'حالة الطلب غير معروفة — الطلب موقوف للمراجعة. تواصل مع خدمة العملاء.', en: 'The order status is unknown — the request is on hold for review. Please contact customer service.' },
};
// ٢٨ ديسمبر ٢٠٢٦ — الطلب قبل الإسناد بيتلغي من العميل في كل مراحل التسعير:
// قيد التسعير / مرسل للعميل / تفاوض (قرار محمد: العميل مايتقفلش عليه طلب لسه بيتسعّر).
// TRIP-01 (٣١ ديسمبر ٢٠٢٦ — عيب ORDER-CANCEL-RETURNS-UNKNOWN-STATE): المسودة ('مسودة') كانت
// معروفة في statuskeys بس مش في القايمة دي، فإلغاء طلب لسه مسودة كان بيرجّع «حالة الطلب غير معروفة»
// والطلب بيفضل مسودة. المسودة طلب العميل نفسه ولسه ماوصلش للعمليات — إلغاؤها مسموح.
const CANCELABLE_KEYS = ['draft', 'submitted', 'under_review', 'pricing', 'sent_to_client', 'negotiating', 'priced', 'approved'];
function clientCanCancel(order, trips) {
  const o = order || {};
  const k = SK.resolveStatusKey(o.status);
  const base = { key: k.key, known: k.known, op: o.code || null };
  const out = (ok, code, extra) => Object.assign(base, { ok: ok, code: code, message_ar: CANCEL_MSG[code].ar, message_en: CANCEL_MSG[code].en }, extra || {});
  if (!k.known) return out(false, 'UNKNOWN_STATUS');
  if (k.key === 'draft') return out(true, 'OK');   // ORDER-DRAFT-LOCKOUT: المسودة تتلغي في أي وقت
  if (k.key === 'cancelled' || k.key === 'rejected' || k.key === 'closed') return out(false, 'ALREADY_CLOSED');
  if (hasStartedTrip(trips)) return out(false, 'TRIP_STARTED');
  if ((Array.isArray(trips) ? trips : []).some((t) => SK.resolveStatusKey(t && t.status).key === 'delivered')) return out(false, 'TRIP_DELIVERED');
  if (CANCELABLE_KEYS.indexOf(k.key) < 0) return out(false, 'UNKNOWN_STATUS');
  // «تم الاتفاق» بلا رحلة: طلب مراجعة للتشغيل، مش إلغاء مباشر (سلوك البوابة الحالي)
  // ٢٨ ديسمبر ٢٠٢٦ — «تم الاتفاق»/«معتمد» بنفسها اتفاق: أي طلب في الحالة دي بيتسجل كطلب إلغاء
  // ويتحوّل للتشغيل، مش إلغاء ذاتي. قبل كده كان لازم accepted_quotes>0 أو agreed===true،
  // فطلب حالته «تم الاتفاق» من غير عروض مقبولة كان بيتلغي ذاتيًا في فترة السماح.
  if (k.key === 'approved') return out(false, 'AGREEMENT_REVIEW', { cancel_requested: true });
  return out(true, 'OK');
}

// ---------- GATES-194 / 183: قفل التعديل لو فيه رحلة غير ملغاة ----------
function orderHasBlockingTrip(order, trips) {
  const o = order || {};
  const list = Array.isArray(trips) ? trips : (Array.isArray(o.trips) ? o.trips : []);
  const blocked = hasNonCancelledTrip(list);
  return { ok: !blocked, code: blocked ? 'ORDER_LOCKED_BY_TRIP' : 'OK', blocked: blocked,
    message_ar: blocked ? 'الطلب مرتبط برحلة قائمة، فمينفعش يتعدّل من البوابة. تواصل مع خدمة العملاء.' : '',
    message_en: blocked ? 'The order has a live trip, so it can’t be edited from the portal. Please contact customer service.' : '' };
}


// ---------- GATES-184 / 185: سلم تعديل الطلب ----------
const EDIT_MSG = {
  OK: { ar: 'تقدر تعدّل الطلب.', en: 'You can edit the order.' },
  ORDER_APPROVED_LOCKED: { ar: 'الطلب معتمد ومقفول للتعديل. أي تغيير يروح لخدمة العملاء.', en: 'The order is approved and locked for editing. Any change goes through customer service.' },
  TRIP_STARTED: { ar: 'الرحلة بدأت، فمينفعش يتعدّل الطلب. تواصل مع خدمة العملاء.', en: 'The trip has started, so the order can’t be edited. Please contact customer service.' },
  PENDING_PRICED: { ar: 'الطلب مُسعَّر وبانتظار الموافقة — التعديل مستني قرار الشركة.', en: 'The order is priced and awaiting approval — editing is pending the company’s decision.' },
  UNKNOWN_STATUS: { ar: 'حالة الطلب غير معروفة — التعديل موقوف للمراجعة. تواصل مع خدمة العملاء.', en: 'The order status is unknown — editing is on hold for review. Please contact customer service.' },
  ORDER_LOCKED_BY_TRIP: { ar: 'الطلب مرتبط برحلة قائمة، فمينفعش يتعدّل من البوابة. تواصل مع خدمة العملاء.', en: 'The order has a live trip, so it can’t be edited from the portal. Please contact customer service.' },
};
const APPROVED_OR_LATER = ['approved', 'assigned', 'in_progress', 'loaded', 'on_way', 'delivered', 'closed'];
// ١٨٥: «معتمد أو بعده» — من مفتاح الحالة أو مفتاح الاعتماد، وأي نص قديم معناه الاعتماد بيتحوّل لمفتاح.
function isApprovedOrLater(order) {
  const o = order || {};
  const k = SK.resolveStatusKey(o.status);
  const a = SK.resolveStatusKey(o.approval);
  const approved = a.key === 'approved' || APPROVED_OR_LATER.indexOf(k.key) >= 0;
  return { approved: approved, key: k.key, known: k.known, approval_key: a.key, approval_known: a.known };
}
// ١٨٤: التعديل للعميل قبل الاعتماد بس — draft / submitted / under_review.
// «مُسعَّر بانتظار الموافقة» معلّقة على قرار محمد (سؤال ١)، فالبوابة ترفضها بكود PENDING_PRICED.
function clientCanEditOrder(order, trips) {
  const o = order || {};
  const k = SK.resolveStatusKey(o.status);
  const base = { key: k.key, known: k.known, op: o.code || null };
  const out = (ok, code, extra) => Object.assign(base, { ok: ok, code: code, message_ar: EDIT_MSG[code].ar, message_en: EDIT_MSG[code].en }, extra || {});
  if (!k.known) return out(false, 'UNKNOWN_STATUS');
  if (hasStartedTrip(trips)) return out(false, 'TRIP_STARTED');
  if (orderHasBlockingTrip(o, trips).blocked) return out(false, 'ORDER_LOCKED_BY_TRIP');
  const al = isApprovedOrLater(o);
  if (al.approved) return out(false, 'ORDER_APPROVED_LOCKED', { approved_key: al.approval_key });
  if (k.key === 'priced' || o.priced === true) return out(false, 'PENDING_PRICED');
  if (['draft', 'submitted', 'under_review'].indexOf(k.key) < 0) return out(false, 'UNKNOWN_STATUS');
  return out(true, 'OK');
}


// ---------- GATES-198: الإقرار على النقلة ----------
// ممنوع على الملغاة أو الباطلة (TRIP_CANCELLED)، ومسموح في كل الحالات الحية والمسلّمة.
// إقرار قديم على نقلة اتلغت بعد كده يفضل مقروء — البوابة بتمنع **إقرار جديد** بس.
const ACK_MSG = {
  OK: { ar: 'تقدر تقر على النقلة.', en: 'You can acknowledge the trip.' },
  TRIP_CANCELLED: { ar: 'لا يمكن الإقرار على نقلة ملغية.', en: 'You can’t acknowledge a cancelled trip.' },
  UNKNOWN_STATUS: { ar: 'حالة النقلة غير معروفة — الإقرار موقوف للمراجعة.', en: 'The trip status is unknown — acknowledgement is on hold for review.' },
};
function canAcknowledgeCustody(op) {
  const o = op || {};
  const k = SK.resolveStatusKey(o.status);
  const base = { op: o.code || null, key: k.key, known: k.known };
  const out = (ok, code) => Object.assign(base, { ok: ok, code: code, message_ar: ACK_MSG[code].ar, message_en: ACK_MSG[code].en });
  if (!k.known) return out(false, 'UNKNOWN_STATUS');
  if (isCancelled(k.key)) return out(false, 'TRIP_CANCELLED');
  return out(true, 'OK');
}


// ---------- GATES-KEYED-ON-FREE-TEXT: المواضع التلاتة اللي كانت فاضلة ----------
// credit-gate.js:134 — «فرد» كانت بتتقارن بالحرف على نوع الطرف وتصنيفه الضريبي.
function isIndividualParty(party) {
  const p = party || {};
  const t = SK.norm(p.type);
  const c = SK.norm(p.tax_class);
  const one = SK.norm('فرد');
  return (t.length > 0 && t.indexOf(one) >= 0) || c === one;
}
// licgate.js:237 — اعتماد المستند كان بيتقارن بنص «معتمد».
function isApprovedDoc(row) {
  const k = SK.resolveStatusKey(row && (row.review != null ? row.review : row.status));
  return k.key === 'approved';
}
// warngate.js:40 — كلمات وضع البوابة (منع/إيقاف/تحذير) كانت بتتقارن بالحرف.
function modeWord(word) {
  const n = SK.norm(word);
  if (!n) return '';
  if (['منع', 'true', 'on', 'yes', '1'].some((x) => SK.norm(x) === n)) return 'block';
  if (['إيقاف', 'ايقاف', 'false', 'no', 'off', '0'].some((x) => SK.norm(x) === n)) return 'off';
  if (['تحذير', 'warn'].some((x) => SK.norm(x) === n)) return 'warn';
  return '';
}

module.exports = { hasCompletePod, POD_MSG, canApproveSettlement, canCloseSettlement, canAcknowledgeCustody, isIndividualParty, isApprovedDoc, modeWord, hasNonCancelledTrip, hasOpenTrip, hasStartedTrip, clientCanCancel, orderHasBlockingTrip, clientCanEditOrder, isApprovedOrLater, MSG, CANCEL_MSG, EDIT_MSG, ACK_MSG };
