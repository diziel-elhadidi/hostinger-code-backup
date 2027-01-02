'use strict';
// DRIVER-LINK-GOES-TO-DOWNLOAD (٢ يناير ٢٠٢٧)
// كل إشعار للسواق كان بياخد `/driver/...`، و`/driver/*` بقى ٣٠١ على `/download` (قرار main ٢٩ ديسمبر:
// تطبيق السواق Flutter، ومدخل النقلة الحقيقي `/t/<token>`). فالإشعار كان بيفتح للسواق صفحة تحميل.
// القاعدة هنا: لينك النقلة الحقيقي لو التوكن موجود؛ وإلا صفحة التحميل زي ما هي.
// **مفيش توليد توكن من هنا** — التوكن بيتولد من شاشة التتبع (`track.js` POST link) بس.
const track = require('./track');
function forTrip(code) {
  const c = String(code || '').trim();
  if (!c) return '/download';
  try { const L = track.linkOf(c); return L && L.token ? '/t/' + L.token : '/download'; } catch (e) { return '/download'; }
}
module.exports = { forTrip };
