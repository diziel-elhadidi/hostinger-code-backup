'use strict';
// ============================================================================
// 2026-12-21 (قرار محمد): الحقل المحسوب أو المخفي داخل النظام مش بيتكتب من الراوت.
//   الراوت القديم كان بيتخطاه ويرجّع 200 — يعني «تم» وهو ما عملش حاجة. ده أسوأ من الرفض.
//   الوحدة دي بتقول أي حقول العميل بعت لها قيمة مختلفة عن المخزّن، والراوت يرفض بيها.
// ============================================================================
function ignoredWrites(fields, body, existing) {
  const list = Array.isArray(fields) ? fields : [];
  const b = body && typeof body === 'object' ? body : {};
  return list.filter((f) => {
    if (!f || !f.k) return false;
    if (!(f.computed || f.noform || f.auto)) return false;
    if (!Object.prototype.hasOwnProperty.call(b, f.k)) return false;
    const ov = existing ? existing[f.k] : undefined;
    return String(ov == null ? '' : ov) !== String(b[f.k] == null ? '' : b[f.k]);
  });
}
module.exports = { ignoredWrites };
