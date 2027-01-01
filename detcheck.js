'use strict';
// detcheck.js — 2026-12-18 (بند ١٦٧): منع الفرق الصامت بين سعر العطلة للعميل وسعرها للمورد.
// الحقلين موجودين منفصلين (meta.js:347: det_rate للعميل و det_rate_s للمورد) ومفيش أي فحص بيربطهم.
// الفحص الموجود (bol.js:1111) بيحذّر من خسارة النقلة عموماً، مش من فرق العطلة.
function detRateWarn(rateC, rateS) {
  const c = rateC == null || rateC === '' ? null : +rateC;
  const s = rateS == null || rateS === '' ? null : +rateS;
  if (c == null || s == null) return '';
  if (!Number.isFinite(c) || !Number.isFinite(s)) return '';
  if (!(c > 0) || !(s > 0)) return '';
  if (s <= c) return '';
  return '⚠ سعر عطلة المورد (' + s + ') أعلى من سعر عطلة العميل (' + c + ') — الفرق مش مغطّى';
}
module.exports = { detRateWarn };
