'use strict';
// test/trip-08-move-gate-http.test.js — TRIP-08 «تم التحميل» / بوابة التحرك
// الفحص على السيرفر الحقيقي: نقلة من غير عربية ولا سواق ولا موافقة عميل
// مايصحّش تتسجل عليها «تحرك للتحميل» (٥)، وشاشة الشروط (move-ready) بتسمّي الناقص.
// على 6b4d42c0 البوابة مش موجودة أصلًا (moveGate/moveReadyOf دوال جديدة).
// التشغيل: node test/trip-08-move-gate-http.test.js
const H = require('./_evharness').boot('trip08b');

(async () => {
  const now = new Date().toISOString();
  H.ins('operations', {
    code: 'OP-MV', client: 'CL-MV', client_name: 'عميل اختبار', from_place: 'القاهرة',
    to_place: 'أسيوط', tons: 20, status: 'مؤكدة', start_date: now.slice(0, 10), created_at: now, updated_at: now,
  });
  const ck = H.sess(H.user('qa-mv-ops', 'operations'));

  let r = await H.call('GET', '/api/op-stages/OP-MV/move-ready', { cookie: ck });
  H.ok('GET op-stages/:code/move-ready بيرد 200', r.status === 200, r.status + ' ' + String(r.body).slice(0, 160));
  const j = r.json || {};
  H.ok('من غير عربية/سواق/موافقة عميل: can_move = false', j.can_move === false, JSON.stringify(j).slice(0, 260));
  H.ok('الشروط الناقصة مسمّاة', Array.isArray(j.blockers) && j.blockers.length > 0, JSON.stringify(j.blockers || []).slice(0, 260));

  r = await H.call('POST', '/api/op-stages', { cookie: ck, body: { code: 'OP-MV', stage: 5 } });
  H.ok('تسجيل «تحرك للتحميل» من غير الشروط → مرفوض', r.status >= 400, r.status + ' ' + String(r.body).slice(0, 220));

  H.done();
})();
