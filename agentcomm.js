'use strict';
// ============================================================================
// ⚠ ملغي — قرار محمد ٢١ ديسمبر ٢٠٢٦ (عبر Main). الموديل المعتمد في tripsplit.js.
//   القديم (٢٠ ديسمبر): العمولة = نسبة × تكلفة العربية، بتتخصم من حساب العربية وبتتضاف لحساب الوكيل.
//   الجديد (٢١ ديسمبر): مصاريف إدارية +٤٪ على العميل · هامش ديزل ٧٪ · عمولة الوكيل ٢٪ **ديزل بتدفعها
//   من هامشها** — مش على العميل ومش على المالك. الملف ده مش مربوط بأي حساب جديد، وسايبناه
//   في مكانه لأن partneracct.js:59 بيستدعيه — مسحه يكسر كشوف الحسابات.
// ============================================================================
// agentcomm.js — عمولة الوكيل على طلبه هو (WP-01 / UJ-AGENT-09)
// قرار محمد 2026-12-20 (عبر Main): «احنا هنخصمها من حساب العربية ونضيفها لحسابه»
//   • الطلب اللي الوكيل عمله بنفسه بياخد agent_code وagent_pct وقت الإنشاء (portal.js).
//   • العمولة = نسبة الوكيل × تكلفة العربية على النقلة (supplier_price، ولو مش متسعّرة: sinv).
//   • بتتخصم من حساب العربية (كشف الشريك/المالك) وبتستحق للوكيل (كشف حسابه) — نفس الرقم من نفس الدالة.
// مفيش قيد هنا: الحساب مشتغل ومتكررش، وأي تعديل على النسبة بيعيد الحساب من بيانات النقلة.
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function ofOperation(o, offer) {
  const f = offer || null;
  const agent = String((f && f.agent_code) || '').trim();
  const pct = Number(f && f.agent_pct) || 0;
  if (!agent || !(pct > 0)) return null;
  const base = o && o.supplier_price != null ? Number(o.supplier_price) : (o && o.sinv != null ? Number(o.sinv) : 0);
  if (!(base > 0)) return null;
  const amount = r2(base * pct / 100);
  if (!(amount > 0)) return null;
  return { agent, pct, base: r2(base), amount, currency: String((o && o.s_cur) || '') || null };
}

module.exports = { ofOperation };
