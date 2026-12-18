'use strict';
// detline.js — 2026-12-18 (بند ٤١١): بند العطلة على البوليصة بنفس اللي بيتطبع على عرض السعر.
// عرض السعر بيطبع المدة المجانية والسعر ومين يتحملها وكسر المدة (public/app.js:5379-5389).
// البوليصة كانت بتطبع نص الإعدادات بس (bol.js:690) — من غير الجهة اللي بتتحمل ولا كسر المدة.
// الدالة دي بتاخد بيانات العطلة من الـsnapshot وبترجع سطر واحد جاهز للطباعة.
function fmtH(n) {
  if (n == null || n === '') return '';
  const v = +n;
  if (!Number.isFinite(v) || v < 0) return '';
  if (v === 0) return 'بدون سماح';
  const t = Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  return t + ' ساعة';
}

function detentionLine(det) {
  if (!det || typeof det !== 'object') return '';
  const bearer = det.bearer === 'العميل' ? 'العميل'
    : det.bearer === 'الشركة' ? 'الشركة'
      : (String(det.bearer || '').trim() || 'حسب الاتفاق');
  const rate = det.rate_c != null && +det.rate_c > 0 ? +det.rate_c : null;
  const block = det.block_hours != null && +det.block_hours > 0 ? +det.block_hours : 6;
  const freeL = fmtH(det.free_load_h);
  const freeU = fmtH(det.free_unload_h);
  const parts = [];
  if (freeL || freeU) {
    parts.push('المدة المجانية: ' + [freeL ? ('تحميل ' + freeL) : '', freeU ? ('تفريغ ' + freeU) : ''].filter(Boolean).join(' · '));
  }
  parts.push(rate != null
    ? ('سعر العطلة ' + rate + ' ج لكل بلوك ' + block + ' ساعات')
    : ('سعر العطلة حسب الاتفاق، والاحتساب بلوك ' + block + ' ساعات'));
  parts.push('أي جزء من البلوك بيتحسب بلوك كامل');
  parts.push('الجهة اللي بتتحملها: ' + bearer);
  return parts.join('. ') + '.';
}

module.exports = { detentionLine, fmtH };
