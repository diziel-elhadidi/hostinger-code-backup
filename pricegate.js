'use strict';
// pricegate.js — UJ-RC-PRICE (اعتماد السعر: منع، مش مراقبة)
// قرار محمد 2026-12-22 (218010972): سعر مش معتمد مايظهرش للعميل ومايتنفذش.
// البوابة كانت موجودة في offers-accept.js بس **مقفولة بمفتاح** price_confirm_enforce (افتراضي false).
// القرار بيقلبها لمنع افتراضي، والمفتاح يفضل موجود عشان الأدمن يقدر يوقفها لو حصل عطل تشغيلي.
function enabled(settings) {
  const s = settings || {};
  if (s.price_confirm_enforce === false) return false;   // إيقاف صريح من الإعدادات بس
  return true;                                           // الافتراضي: منع
}

// بيرجّع { ok, why, price } — ok:false يعني قبول الطلب ممنوع
function acceptBlocked(offerRow, settings) {
  if (!enabled(settings)) return { ok: true, why: 'GATE_OFF' };
  const at = offerRow && offerRow.price_confirmed_at;
  const price = offerRow ? offerRow.price : null;
  if (at) return { ok: true, why: 'CONFIRMED', price, at };
  return {
    ok: false,
    why: 'PRICE_NOT_CONFIRMED',
    price,
    message: 'العميل لم يؤكد كتابةً السعر النهائي بعد — لا يمكن تفعيل الطلب قبل تأكيد السعر.',
  };
}

module.exports = { enabled, acceptBlocked };
