'use strict';
// ============================================================================
// pricingstate.js — قاعدة «موافقة السعر» على الطلب (بند UI-124)
//
// العيب: التطبيق بيبعت pricing_state=accepted لما جلب السعر يفشل، والسيرفر كان بيخزنه
// كأنه موافقة على سعر — موافقة على سعر محدش شافه، ومعاها تسجيل price_confirmed_at.
// القاعدة (قرار main ٢٥ ديسمبر): مفيش accepted من غير سعر. السيرفر بيرفض بخطأ واضح،
// ونص الرسالة في تطبيق العميل بيتسجل في قايمة «مستني بيلد».
// ============================================================================
const STATES = ['accepted', 'counter', 'needs_quotes'];

function check(x) {
  const o = x || {};
  const state = String(o.pricing_state == null ? '' : o.pricing_state).trim().toLowerCase();
  if (!state) return { ok: true, state: '' };
  if (!STATES.includes(state)) return { ok: true, state: '' };            // قيمة غير معروفة = تتشال زي ما كان
  const hint = Number(o.price_hint);
  if (state === 'accepted' && !(hint > 0)) {
    return { ok: false, code: 'PRICE_NOT_SHOWN', state, error: 'الموافقة على السعر لازم تكون على سعر ظاهر: مفيش سعر مرفق بالطلب. أعد تحميل الصفحة واتأكد من السعر قبل ما توافق — مفيش موافقة بتتسجل على سعر محدش شافه.' };
  }
  if (state === 'counter' && !(Number(o.counter_price) > 0)) {
    return { ok: false, code: 'COUNTER_NO_PRICE', state, error: 'السعر المقترح: اكتب رقم أكبر من صفر.' };
  }
  return { ok: true, state };
}
module.exports = { check, STATES };
