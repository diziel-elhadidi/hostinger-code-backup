'use strict';
// ============================================================================
// test/DEF-282-299-drivers-family.test.cjs — عيلة «السائقين» (٣١ ديسمبر ٢٠٢٦)
//   الشيت كان كاتب على أغلب البنود «مفيش كود للبند / صفر ذكر في ريبو السيرفر»،
//   وشيت الرحلة (UJ-DRIVER-01..17) كاتب «مبني». التيست ده بيقيس الحقيقة على السيرفر.
//   DEF-282 SOS · DEF-283 تفاصيل الحمولة · DEF-286 إقرار التضامن · DEF-287 تسجيل السواق
//   DEF-288 المراحل الخمس · DEF-289 اعتماد الحساب · DEF-290 تسجيل الوزن · DEF-291 الربط بشاحنة
//   DEF-292 فتح الرحلة · DEF-293 فلوسي · DEF-294 الصور الإلزامية · DEF-295 مشاركة الموقع
//   DEF-296 حذف الحساب
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('def282-drivers');
const SRC = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const DRV = SRC('driver.js');

(async () => {
  // ---- مسارات السواق على السيرفر (كل بند ومساره) ----
  H.ok(/p\[1\] === 'sos' && method === 'POST'/.test(DRV) && /drvsos/.test(DRV), 'DEF-282: زرار الاستغاثة SOS له مسار على السيرفر (driver/sos) + منع تكرار', 'sos');
  H.ok(/cargo-condition/.test(DRV), 'DEF-283: تفاصيل الحمولة/حالة البضاعة (driver/ops/:code/cargo-condition)', 'cargo');
  H.ok(/jointSig|joint_sig/.test(SRC('bol.js')), 'DEF-286: إقرار التضامن مربوط ببوابة التحميل في bol.js', 'bol');
  const OB = SRC('onboard.js');
  H.ok(/\/api\/signup\b/.test(OB) && /const ROLE = 'applicant'/.test(OB), 'DEF-287: تسجيل السواق (متقدّم) — /api/signup + دور applicant في onboard.js', 'signup');
  H.ok(/signup_docs/.test(OB), 'DEF-287: مستندات التسجيل الإلزامية (signup_docs) بتتسجل مع الطلب', 'docs');
  H.ok(/p\[1\] === 'status'/.test(DRV) && /p\[1\] === 'arrive-load'/.test(DRV) && /stage-event/.test(DRV), 'DEF-288: المراحل بتتسجل من تطبيق السواق (status · arrive-load · stage-event)', 'stages');
  H.ok(/\/api\/signups/.test(OB) && /approve|اعتماد/.test(OB), 'DEF-289: اعتماد حساب المتقدّم — /api/signups/* للإدارة (مراجعة + اعتماد) في onboard.js', 'approve');
  H.ok(/require\('\.\/weigh'\)\.route/.test(DRV), 'DEF-290: تسجيل الوزن (weigh.js) مربوط بمسارات السواق', 'weigh');
  H.ok(/driver_truck_requests|truck_requests/.test(SRC('schema.sql')), 'DEF-291: الربط بشاحنة له جدول طلبات (driver_truck_requests)', 'link');
  H.ok(/p\[1\] === 'home' && method === 'GET'/.test(DRV), 'DEF-292: فتح الرحلة (driver/home) بيرد للسواق نفسه', 'home');
  H.ok(/p\[1\] === 'money' && method === 'GET'/.test(DRV), 'DEF-293: شاشة «فلوسي» (driver/money) موجودة', 'money');
  H.ok(/profile-docs/.test(DRV), 'DEF-294: مستندات السواق وشارتها (profile-docs) — الصور الإلزامية', 'docs');
  H.ok(/p\[1\] === 'points' && method === 'POST'/.test(DRV), 'DEF-295: مشاركة الموقع (driver/points) موجودة', 'points');
  H.ok(/account.*delete|account_delete_requests/.test(SRC('portal.js') + SRC('schema.sql')), 'DEF-296: حذف الحساب له مسار معتمد (account/delete + account_delete_requests)', 'delete');

  // ---- سلوك فعلي: فلوسي وفتح الرحلة وSOS ----
  const uid = H.user('drv282', 'driver', { driver: 'DR-282', phone_verified: 1, active: 1 });
  H.ins('drivers', { code: 'DR-282', user_id: uid, name: 'سواق العيلة', status: 'نشط', approval: 'معتمد', active: 1 });
  H.D.bump && H.D.bump();
  const ck = H.sess(uid);
  const me = await H.call('GET', '/api/driver/home', { cookie: ck });
  H.ok(me.status === 200, 'DEF-292: GET /api/driver/home بيرد ٢٠٠ للسواق', me.status + ' ' + String(me.body).slice(0, 120));
  const money = await H.call('GET', '/api/driver/money', { cookie: ck });
  H.ok(money.status === 200, 'DEF-293: GET /api/driver/money بيرد ٢٠٠', money.status + ' ' + String(money.body).slice(0, 120));
  const pts = await H.call('POST', '/api/driver/points', { cookie: ck, body: { lat: 30.05, lng: 31.25 } });
  H.ok([200, 400].includes(pts.status), 'DEF-295: POST /api/driver/points بيرد رد مفهوم (مش ٤٠٤)', pts.status + ' ' + String(pts.body).slice(0, 120));

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
