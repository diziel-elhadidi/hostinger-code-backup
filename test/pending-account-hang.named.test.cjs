'use strict';
// PENDING-ACCOUNT-HANG: حساب بوابة «بانتظار المراجعة» بياخد رد صريح (403 ورسالة) على الدخول — مش تعليق ولا ٤٠٤ في كل شاشة.
const N = require('./_named')('PENDING-ACCOUNT-HANG');
const H = require('./_evharness').boot('named-pending');
(async () => {
  const uid = H.user('p_wait', 'portal');
  H.ins('signups', { user_id: uid, kind: 'client', name: 'x', phone: '0100', status: 'بانتظار المراجعة', created_at: new Date().toISOString() });
  const r = await H.call('POST', '/api/login', { body: { username: 'p_wait', password: 'pw-p_wait' } });
  N.ok(!r.timeout && r.status > 0, 'فيه رد (مش تعليق)', r.status);
  // ٢٩ ديسمبر ٢٠٢٦ (قرار محمد — PENDING-BUT-CAN-ORDER): العميل اللي بانتظار المراجعة بيدخل ويطلب،
  // مفيش حجب. المرفوض بس هو اللي بيتحجب. اللي البند بيمنعه هو **التعليق** — طلب من غير أي رد.
  N.ok(r.status === 200, 'حساب بانتظار المراجعة بيدخل (قرار محمد: المراجعة مش حجب)', r.status);
  { const OB = require('../onboard');
    N.ok(OB.loginBlockReason({ id: uid, role: 'portal' }) === null, 'والقاعدة في الكود: مفيش سبب حجب لعميل بانتظار المراجعة');
    const rej = H.user('p_rej', 'portal');
    H.ins('signups', { user_id: rej, kind: 'client', name: 'y', phone: '0101', status: 'مرفوض', reason: 'بيانات ناقصة', created_at: new Date().toISOString() });
    const rr = await H.call('POST', '/api/login', { body: { username: 'p_rej', password: 'pw-p_rej' } });
    N.ok(rr.status === 403 && /مرفوض|رفض/.test(rr.body), 'الحساب المرفوض لسه محجوب برسالة واضحة', rr.status + ' ' + rr.body.slice(0, 120)); }
  N.done();
})();
