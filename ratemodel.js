'use strict';
// ============================================================================
// ratemodel.js — جدول الفلوس الجديد (قرار main ٣١ ديسمبر ٢٠٢٦، بانتظار تأكيد محمد):
//   • المالك = سعر العربية كامل — صفر خصم.
//   • ديزل = نسبة (diesel_pct) **من سعر العربية**، بتتضاف فوق سعر العميل.
//   • الوكيل = نسبة (agent_commission_pct) من سعر العربية، بتخرج من نصيب ديزل.
// كل النسب من الإعدادات (ratedefaults.js) — مفيش رقم في الملف ده.
// المثال المرجعي: عربية ٤٨٬٠٠٠ ⇒ عميل ٥١٬٨٤٠ · ديزل ٣٬٨٤٠ · وكيل ٩٦٠ (منهم) · مالك ٤٨٬٠٠٠.
// ============================================================================
const RD = require('./ratedefaults');

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// جدول على مبلغ عربية. admin/vat بيتحسبوا بره (فوق سعر العميل) زي ما كانوا.
function table(truckPrice, rates) {
  const R = rates || { truck: RD.num(RD.KEYS.truck), diesel: RD.num(RD.KEYS.diesel), agent: RD.num(RD.KEYS.agent) };
  const price = r2(truckPrice);
  if (!(price > 0)) return { ok: false, reason: 'سعر العربية لازم يكون أكبر من صفر' };
  const owner = r2(price * R.truck);            // المالك: سعر العربية كامل في الجدول الجديد
  const diesel = r2(price * R.diesel);          // ديزل: نسبة من سعر العربية، فوق سعر العميل
  const agent = r2(price * R.agent);            // الوكيل: من سعر العربية، بتخرج من نصيب ديزل
  const dieselNet = r2(diesel - agent);
  const client = r2(price + diesel);
  return { ok: true, truck_price: price, owner, diesel, agent, diesel_net: dieselNet, client,
    check: r2(owner + dieselNet + agent) === client };
}

module.exports = { table, r2 };
