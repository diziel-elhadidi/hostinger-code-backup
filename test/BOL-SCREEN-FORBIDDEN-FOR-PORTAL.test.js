'use strict';
// BOL-SCREEN-FORBIDDEN-FOR-PORTAL — بند: «بوابة العميل مالهاش وصول لشاشة البوليصة أصلًا:
// GET /api/bol/<code> بجلسة عميل → ٤٠٣». المطلوب: جلسة بوابة ما توصلش لبيانات البوليصة، والرد صريح ٤٠٣.
const N = require('./_named')('BOL-SCREEN-FORBIDDEN-FOR-PORTAL');
const H = require('./_evharness').boot('bolportal');
(async () => {
  const ck = H.sess(H.user('qa-portal-bol', 'portal'));
  const r = await H.call('GET', '/api/bol/BOL-TEST-1', { cookie: ck });
  N.ok(r.status === 403, 'جلسة البوابة بتترفض على شاشة البوليصة (٤٠٣)', r.status + ' ' + String(r.body || '').slice(0, 160));
  N.ok(!/\d{2,}/.test(String(r.body || '')) || r.status === 403, 'مفيش أي بيانات بوليصة بتتسرب في الرد', String(r.body || '').slice(0, 120));
  N.done();
})();
