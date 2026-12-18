'use strict';
// L3: بوابة CSRF للطلبات اللي راكبة على جلسة كوكي.
// الطلب اللي معاه كوكي جلسة (sid/csid) لازم يثبت إنه جاي من الواجهة (x-requested-with: app)
// أو بمفتاح API. الطلب من غير جلسة كوكي مش معرّض لـCSRF، فمش بيتوقف هنا.
function cookieSession(req) {
  const raw = String((req && req.headers && req.headers.cookie) || '');
  return /(?:^|;\s*)(?:sid|csid)=/.test(raw);
}
function blocked(req, method) {
  const m = String(method || (req && req.method) || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
  if (!cookieSession(req)) return false;
  const h = (req && req.headers) || {};
  if (h['x-requested-with'] === 'app') return false;
  if (h['x-api-key']) return false;
  if (h['authorization']) return false;
  return true;
}
module.exports = { blocked, cookieSession };
