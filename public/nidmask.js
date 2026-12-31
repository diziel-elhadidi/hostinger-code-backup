/* nidmask.js — DEF-005 (٣١ ديسمبر ٢٠٢٦): طبقة العرض التانية لتقنيع الرقم القومي.
   السيرفر بيرجّع الرقم مقنّع لغير أصحاب الصلاحية (nidguard.forDisplay)؛ الطبقة دي بتمنع
   أي رسم للرقم كامل في الواجهة لو الصلاحية مش موجودة — دفاع في العمق مش بديل عن السيرفر. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DZNid = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var MASK = '••••••••••';
  var FULL_ROLES = ['admin', 'executive', 'hr_officer'];
  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function isMasked(v) { return /[•*\u2022\u25CF]/.test(String(v == null ? '' : v)); }
  function maskNid(v) {
    var s = String(v == null ? '' : v);
    if (!s) return '';
    if (isMasked(s)) return s;
    var d = digits(s);
    if (!d || d.length <= 4) return s;
    return MASK + d.slice(-4);
  }
  function canSeeFull(role) { return FULL_ROLES.indexOf(String(role || '')) >= 0; }
  function forDisplay(v, role) { return canSeeFull(role) ? String(v == null ? '' : v) : maskNid(v); }
  return { maskNid: maskNid, forDisplay: forDisplay, canSeeFull: canSeeFull, isMasked: isMasked };
});
