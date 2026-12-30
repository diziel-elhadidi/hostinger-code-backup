'use strict';
// test/trip-08-load-gates.test.js — TRIP-08 «تم التحميل»
// الفحص: التحويل لمرحلة «تم التحميل» لازم يعدّي على بواباتها (سعر العميل · تحصيل مستحق الوصول · صور التحميل).
// نقلة من غير أي من دول مايصحّش تتحول. على 6b4d42c0 التحويل كان بيعدّي.
// التشغيل: node test/trip-08-load-gates.test.js
const H = require('./_evharness').boot('trip08');

(async () => {
  const now = new Date().toISOString();
  H.ins('operations', {
    code: 'OP-T8', client: 'CL-T8', client_name: 'عميل اختبار', from_place: 'القاهرة',
    to_place: 'أسيوط', tons: 20, status: 'مؤكدة', start_date: now.slice(0, 10), created_at: now, updated_at: now,
  });
  const ck = H.sess(H.user('qa-t8-admin', 'admin'));

  const r = await H.call('PUT', '/api/operations/OP-T8', { cookie: ck, body: { status: 'تم التحميل' } });
  const body = String(r.body || '');
  H.ok('نقلة من غير سعر/تحصيل/صور مينفعش تتحول لـ«تم التحميل»', r.status >= 400, r.status + ' ' + body.slice(0, 220));
  H.ok('الرسالة بتوضح السبب (سعر أو تحصيل أو صور)', /سعر|تحصيل|مستحق|صور/.test(body), body.slice(0, 220));

  H.done();
})();
