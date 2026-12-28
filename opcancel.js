'use strict';
// UJ-LOAD-34: قواعد إلغاء النقلة في الطريق.
// الإلغاء بيمس فلوس ومخزون، فشروطه في مكان واحد قابل للاختبار بدل ما تكون مكتوبة جوّه مسار الحفظ:
//   سبب مكتوب · مفيش دفعات مسجلة · مفيش تسوية معتمدة للمورد · مفيش فواتير إيجار مفتوحة · مفيش عُهد سارية.
// من يملك الإلغاء (الإدارة فقط) بيُفحص في المسار نفسه (server.js) قبل النداء ده.
const nz = (v) => v != null && v !== '' && Number(v) !== 0;
const MSG_REASON = 'سبب الإلغاء مطلوب عند إلغاء الرحلة. اكتبه في (cancel_reason)';
const MSG_PAY = 'فيه دفعات مسجلة على النقلة. الغِ قيود الدفعات أولاً من صفحة الحسابات.';
const MSG_SETTLED = 'النقلة معتمدة للصرف للمورد. الإدارة تلغي اعتماد التسوية أولاً.';
const MSG_RENT = 'على النقلة فواتير إيجار. الغِها أو ارفضها أولاً من (فواتير الإيجار).';
const MSG_CUSTODY = 'على النقلة عُهد سارية. الغِ العُهد أولاً من سجل العُهد.';

// full = النقلة بعد التعديل (فيه cancel_reason)، ex = النقلة المحسوبة قبل التعديل (فيها _clinked/_slinked/_settled/_rent_all/العهد)
function check(full, ex, u) {
  if (!String((full && full.cancel_reason) || '').trim()) return { ok: false, code: 'reason', msg: MSG_REASON };
  const paid = ex ? Math.round(((Number(ex._clinked) || 0) + (Number(ex._others) || 0)) * 100) / 100 : 0;
  if (ex && (ex._clinked > 0 || ex._slinked > 0 || ex._others > 0)) {
    // REFUND-ON-CANCEL (قرار محمد ٢٨ ديسمبر ٢٠٢٦): الإلغاء بعد دفع مسموح للمالك والمحاسب فقط،
    // وبيرجع معاه خطة الاسترداد عشان المسار يعمل إشعار الدائن التلقائي.
    const R = require('./refund');
    if (!R.canOverride(u)) return { ok: false, code: 'payments', msg: MSG_PAY };
    return { ok: true, paid, refund: R.plan(paid, ex || full) };
  }
  if (ex && ex._settled) return { ok: false, code: 'settled', msg: MSG_SETTLED };
  if (ex && (ex._rent_all || []).some((b) => b._on || b._wait)) return { ok: false, code: 'rent', msg: MSG_RENT };
  if (ex && (nz(ex.c_custody) || nz(ex.s_custody))) return { ok: false, code: 'custody', msg: MSG_CUSTODY };
  return { ok: true, paid, refund: require('./refund').plan(paid, ex || full) };
}

module.exports = { check, MSG_REASON, MSG_PAY, MSG_SETTLED, MSG_RENT, MSG_CUSTODY };
