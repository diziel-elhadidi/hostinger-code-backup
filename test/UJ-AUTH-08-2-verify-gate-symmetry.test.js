'use strict';
// UJ-AUTH-08-2 — «عدم تماثل في حارس التحقق: قبول الربط مفتوح ورفضه مقفول لغير المتحقق»
// (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// القاعدة: الربط بين حساب وكيان (عربية/طرف/وكيل) بيدّي حقوق. الحارس لازم يمنع القرار في الاتجاهين
// لنفس السبب — قبل الإصلاح كان `POST /api/links/decide` (قبول ورفض) بيعدّي لغير المتحقق،
// بينما `POST /api/portal/links/:id/approve|reject` محجوب: نفس الفعل، حكمين.
const H = require('./_evharness').boot('ujauth082');

(async () => {
  const uv = H.user('qa.uv082', 'portal', { email_verified: 0, phone_verified: 0, party: null });
  const ckUv = H.sess(uv);
  const needVerify = (r) => !!(r.json && r.json.need_verify);

  const d1 = await H.call('POST', '/api/links/decide', { cookie: ckUv, body: { id: 1, action: 'accept' } });
  H.ok('UJ-AUTH-08-2 · قبول الربط محجوب لغير المتحقق', needVerify(d1), 'status ' + d1.status + ' · ' + String(d1.body).slice(0, 120));
  const d2 = await H.call('POST', '/api/links/decide', { cookie: ckUv, body: { id: 1, action: 'reject', reason: 'مش بتاعي' } });
  H.ok('UJ-AUTH-08-2 · رفض الربط محجوب بنفس الحكم (تماثل)', needVerify(d2), 'status ' + d2.status + ' · ' + String(d2.body).slice(0, 120));
  const d3 = await H.call('POST', '/api/links/end', { cookie: ckUv, body: { id: 1 } });
  H.ok('UJ-AUTH-08-2 · إنهاء الربط محجوب لغير المتحقق', needVerify(d3), 'status ' + d3.status + ' · ' + String(d3.body).slice(0, 120));

  // المتحقق مابيتحجبش (الحارس ما بقاش أوسع من اللازم)
  const v = H.user('qa.v082', 'portal', { email_verified: 1, phone_verified: 0, party: null });
  const ckV = H.sess(v);
  const d4 = await H.call('POST', '/api/links/decide', { cookie: ckV, body: { id: 1, action: 'accept' } });
  H.ok('UJ-AUTH-08-2 · المتحقق بيعدّي الحارس', !needVerify(d4), 'status ' + d4.status + ' · ' + String(d4.body).slice(0, 120));

  // طلب الربط (مش قرار) بيفضل مفتوح — الحارس على القرار مش على الطلب
  const d5 = await H.call('POST', '/api/links/request', { cookie: ckUv, body: { kind: 'truck', truck: 'T1' } });
  H.ok('UJ-AUTH-08-2 · طلب الربط لسه مفتوح لغير المتحقق', d5.status === 200, 'status ' + d5.status + ' · ' + String(d5.body).slice(0, 120));

  // بوابة الشريك (approve/reject) محجوبة أصلاً — نتأكد إنها لسه متماثلة مع نفس الحكم
  const d6 = await H.call('POST', '/api/portal/links/1/approve', { cookie: ckUv, body: {} });
  const d7 = await H.call('POST', '/api/portal/links/1/reject', { cookie: ckUv, body: { reason: 'x' } });
  H.ok('UJ-AUTH-08-2 · اعتماد ربط الشريك محجوب', needVerify(d6), 'status ' + d6.status);
  H.ok('UJ-AUTH-08-2 · رفض ربط الشريك محجوب', needVerify(d7), 'status ' + d7.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
