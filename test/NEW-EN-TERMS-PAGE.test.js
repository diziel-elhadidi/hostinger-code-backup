'use strict';
// NEW-EN-TERMS-PAGE — بند: «/en/terms = 404 ومفيش public/en/terms.html في الشجرة أصلاً — الصفحة مش موجودة».
// المطلوب: صفحة الشروط الإنجليزية موجودة وبترد ٢٠٠.
const N = require('./_named')('NEW-EN-TERMS-PAGE');
const H = require('./_evharness').boot('enterms');
(async () => {
  const r = await H.call('GET', '/en/terms', {});
  N.ok(r.status === 200, 'صفحة الشروط الإنجليزية /en/terms بترد ٢٠٠', String(r.status) + ' ' + String(r.body || '').slice(0, 120));
  const t = await H.call('GET', '/terms', {});
  N.ok(t.status === 200, 'صفحة الشروط العربية /terms شغالة (مرجع للمقارنة)', String(t.status));
  N.done();
})();
