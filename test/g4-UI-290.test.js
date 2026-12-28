'use strict';
// test/g4-UI-290.test.js — UI-290: إشعارات الإحالة بتفتح /client/#/referral والبوابة مالهاش route بالاسم ده.
//   يعني الضغط بيوقع على الرئيسية. المطلوب: route اسمه referral في بوابة العميل.
const { src, fnBody, ok, done } = require('./_g4');
const A = src('public/app.js');
const routeBody = fnBody(A, 'async function portalRoute() {') || '';
ok(!!routeBody, 'portalRoute موجودة');
ok(/k === 'referral'/.test(routeBody), 'UI-290 · البوابة فيها route اسمه referral');
const A2 = src('public/app.js');
ok(/async function portalReferral\(/.test(A2), 'UI-290 · شاشة الإحالة portalReferral موجودة');
ok(/api\('portal\/referral'\)/.test(A2), 'UI-290 · الشاشة بتقرا من portal/referral (نفس مسار التطبيق)');
ok(/\['referral', 'الإحالة'/.test(A2), 'UI-290 · الإحالة في تنقل العميل');
const REF = src('referral.js');
ok(/url: '\/client\/#\/referral'/.test(REF), 'UI-290 · الإشعار لسه بيفتح /client/#/referral (ده اللي لازم يشتغل)', /url: '\/client\/#\/referral'/.test(REF));
done('UI-290');
