'use strict';
// مساعد مشترك لتيستات أنواع العربية (M-276 · ١ يناير ٢٠٢٧) — مش تيست لوحده.
// قرار محمد ١ يناير ٢٠٢٧ (عبر main · رسالة 334071084): القايمة المسعّرة سبعة — جامبو · مبردة · ستائر ·
//   جوانب · مسطح · كونتر صب · لوبيد. «تريلا» عيلة مش نوع (trailerAllowed=false على الإنشاء).
//   التعديل بيتسامح مع النوع المخزّن نفسه بس (grandfathered) — TRUCK-TYPE-STRICT-ON-CREATE (48a5fef21).
// السبعة بتيجي من الإعدادات (lists.truck_types ⇒ pricing.factors truck)، زي إعدادات التيست (59a6663d3).
const SEVEN = ['جامبو', 'مبردة', 'ستائر', 'جوانب', 'مسطح', 'كونتر صب', 'لوبيد'];
const TRAILER_FAMILY = ['تريلا', 'ترلة', 'جرار'];
function seedSeven(D) {
  const S = D.getSettings() || {};
  D.setSetting('lists', Object.assign({}, S.lists || {}, { truck_types: SEVEN.slice(), pricing_truck_types: SEVEN.slice() }));
  try { D.db.prepare("DELETE FROM settings WHERE k='pricing'").run(); } catch (e) { }   // pricing.get() يتبني من الإعدادات دي
  try { D.bump && D.bump(); } catch (e) { }
}
module.exports = { SEVEN, TRAILER_FAMILY, seedSeven };
