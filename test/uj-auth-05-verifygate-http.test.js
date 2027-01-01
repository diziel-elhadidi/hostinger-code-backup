'use strict';
// test/uj-auth-05-verifygate-http.test.js — UJ-AUTH-05: إثبات سلوك على السيرفر الحقيقي.
// المطلوب: الحاجز يمسك العمليات الحساسة الحقيقية (settle · approve · pricing · caps) لأي حساب غير متحقق،
// وأي راوت جديد حساس ما يعدّيش بالسهو — مهما كان مكانه في الموزّع (موديول أو شاشة أو تسعير).
// القراءة والتنقل مفتوحين: GET operations مش محجوز.
// التشغيل: node test/uj-auth-05-verifygate-http.test.js
const H = require('./_evharness').boot('ujauth05');

(async () => {
  // غير متحقق (لا إيميل ولا موبايل مؤكد)
  const ckUnv = H.sess(H.user('qa-unv-op', 'operations', { email_verified: 0, phone_verified: 0 }));
  const ckUnvAdm = H.sess(H.user('qa-unv-adm', 'admin', { email_verified: 0, phone_verified: 0 }));
  // متحقق
  const ckVer = H.sess(H.user('qa-ver-adm', 'admin', { email_verified: 1, phone_verified: 0 }));
  const isGate = (r) => r.status === 403 && !!(r.json && r.json.need_verify === true);

  // ١) إقفال التسوية: POST /api/operations/:code/settle
  let r = await H.call('POST', '/api/operations/OP-1/settle', { cookie: ckUnv, body: {} });
  H.ok('POST operations/OP-1/settle لغير المتحقق → 403', isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ٢) عكس التسوية
  r = await H.call('POST', '/api/operations/OP-1/unsettle', { cookie: ckUnv, body: {} });
  H.ok('POST operations/OP-1/unsettle لغير المتحقق → 403', isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ٣) اعتماد قيد
  r = await H.call('POST', '/api/ledger/L-1/approve', { cookie: ckUnv, body: {} });
  H.ok('POST ledger/L-1/approve لغير المتحقق → 403', isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ٤) صرف مصروف — فعل حساس في آخر المسار
  r = await H.call('POST', '/api/expenses/EX-1/pay', { cookie: ckUnv, body: {} });
  H.ok('POST expenses/EX-1/pay لغير المتحقق → 403', isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ٥) تعديل التسعير — كان بيعدّي لأن شاشة التسعير بتتنفّذ قبل الحاجز القديم
  r = await H.call('PUT', '/api/pricing', { cookie: ckUnvAdm, body: { tiers: [] } });
  H.ok('PUT pricing لغير المتحقق → 403', isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ٧) تعديل حساب/صلاحيات
  r = await H.call('PUT', '/api/users/1', { cookie: ckUnvAdm, body: { name: 'x' } });
  H.ok('PUT users/:id لغير المتحقق → 403', isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ٨) القراءة مش محجوزة: GET operations
  r = await H.call('GET', '/api/operations', { cookie: ckUnv });
  H.ok('GET operations لغير المتحقق → مش محجوز', !isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ٩) الشاشات العادية (قراءة تسعير) مش محجوزة
  r = await H.call('GET', '/api/pricing', { cookie: ckUnv });
  H.ok('GET pricing لغير المتحقق → مش محجوز', !isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ١٠) إنشاء نقلة مش محجوز (غير المتحقق بيشتغل ويتنقل)
  r = await H.call('POST', '/api/operations', { cookie: ckUnv, body: {} });
  H.ok('POST operations (إنشاء) لغير المتحقق → مش محجوز', !isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ١١) المتحقق بيعدي (الطلب بيوصل للراوت نفسه — مش 403 حاجز)
  r = await H.call('PUT', '/api/pricing', { cookie: ckVer, body: { tiers: [] } });
  H.ok('PUT pricing للمتحقق → مش محجوز', !isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  // ١٢) الرسالة عربية ومفهومة
  r = await H.call('POST', '/api/operations/OP-1/settle', { cookie: ckUnv, body: {} });
  H.ok('رسالة الحاجز عربية (تأكيد حسابك)', /تأكيد حسابك/.test(String((r.json && r.json.error) || r.body || '')), String(r.body).slice(0, 200));

  // ١٣) بدون جلسة: مفيش حاجز تحقق (المصادقة نفسها هي اللي بترفض)
  r = await H.call('GET', '/api/operations');
  H.ok('بدون جلسة → مش حاجز تحقق', !isGate(r), r.status + ' ' + String(r.body).slice(0, 160));

  H.done();
})().catch((e) => { console.log('FAIL crash: ' + (e && e.stack || e)); process.exit(1); });
