'use strict';
// UI-181 — بند: «الزرار في المحتوى اللي جوجل بيقراه بيودّي /ar/quote، ومفيش أي مسار /ar/ في السيرفر
// (بيرجّع 404). جوجل والزائر من غير JavaScript بيشوفوا لينك مكسور في أهم CTA».
// المطلوب: /ar/quote يرد صفحة حقيقية، مش ٤٠٤.
const N = require('./_named')('UI-181');
const H = require('./_evharness').boot('u181');
(async () => {
  const r = await H.call('GET', '/ar/quote', {});
  N.ok(r.status === 200, 'مسار /ar/quote بيرد ٢٠٠ (لينك الـCTA مش مكسور)', String(r.status) + ' ' + String(r.body || '').slice(0, 120));
  N.done();
})();
