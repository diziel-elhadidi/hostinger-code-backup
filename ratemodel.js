'use strict';
// ============================================================================
// ratemodel.js — جدول الفلوس (قرار محمد ٣١ ديسمبر ٢٠٢٦، مؤكد بالنص عبر main):
//   • المالك = سعر العربية **صافي — صفر خصم**.
//   • الوكيل = نسبة (agent_commission_pct) من سعر العربية.
//   • ديزل = نسبة من سعر العميل (diesel_client_pct) + نسبة من سعر العربية (diesel_truck_pct)
//            **ناقص** نصيب الوكيل.
//   • الباقي = تأمين ومصاريف.
// كل النسب من الإعدادات (ratedefaults.js) — مفيش رقم في الملف ده.
// المرجع: ١٠٠٬٠٠٠ عميل / ٨٠٬٠٠٠ عربية ⇒ مالك ٨٠٬٠٠٠ · ديزل ٧٬٠٠٠ · وكيل ١٬٦٠٠ · الباقي ١١٬٤٠٠.
//          ٦٠٬٠٠٠ عميل / ٤٨٬٠٠٠ عربية ⇒ مالك ٤٨٬٠٠٠ · ديزل ٤٬٢٠٠ · وكيل ٩٦٠ · الباقي ٦٬٨٤٠.
// ============================================================================
const RD = require('./ratedefaults');

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// rates: { truck, agent, diesel_client, diesel_truck } — كسور (0.02 = ٢٪)
function table(prices, rates) {
  const P = prices || {};
  const R = rates || {
    truck: RD.num(RD.KEYS.truck), agent: RD.num(RD.KEYS.agent),
    diesel_client: RD.num(RD.KEYS.diesel_client), diesel_truck: RD.num(RD.KEYS.diesel_truck),
  };
  const client = r2(P.client), truck = r2(P.truck);
  if (!(client > 0)) return { ok: false, reason: 'سعر العميل لازم يكون أكبر من صفر' };
  if (!(truck > 0)) return { ok: false, reason: 'سعر العربية لازم يكون أكبر من صفر' };
  if (truck > client) return { ok: false, reason: 'سعر العربية أكبر من سعر العميل — الجدول ما يقفلش' };
  const owner = r2(truck * R.truck);                                    // صافي، صفر خصم
  const agent = r2(truck * R.agent);                                    // من سعر العربية
  const diesel = r2(client * R.diesel_client + truck * R.diesel_truck - agent);
  const rest = r2(client - owner - diesel - agent);                      // تأمين ومصاريف
  return {
    ok: true, client, truck, owner, agent, diesel, rest,
    diesel_client_part: r2(client * R.diesel_client), diesel_truck_part: r2(truck * R.diesel_truck),
    check: r2(owner + diesel + agent + rest) === client,
  };
}

module.exports = { table, r2 };
