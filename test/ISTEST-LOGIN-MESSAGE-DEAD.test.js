'use strict';
// ٣٠ ديسمبر ٢٠٢٦ — بند ISTEST-LOGIN-MESSAGE-DEAD (فريق IT · عيب كود):
// الشيت قال «رسالة الحساب التجريبي في مسار الدخول بقت كود ميت لأن الفلتر بيمنعها».
// التحقق من الكود: users مش من جداول فلتر التيست أصلًا، والرسالة مفتاح قاموس غير مستخدم،
// والبوابة reviewGate معرّفة ومش متنادى عليها. القرار: نشيل الكود الميت، ومنغيّرش أي سلوك.
const N = require('./_named')('ISTEST-LOGIN-MESSAGE-DEAD');
const twofa = N.read('twofa.js');
const srv = N.read('server.js');
const dbjs = N.read('db.js');
const en = N.read('public/i18n-en.js');
const app = N.read('public/app.js');

N.ok(!/function reviewGate\(/.test(twofa), '١) reviewGate() الكود الميت اتشال من twofa.js');
N.ok(!/reviewGate,/.test(twofa) && !/reviewGate\b/.test(twofa.replace(/ISTEST-LOGIN-MESSAGE-DEAD[\s\S]*?مسجّل كبند مستقل\./, '')), '٢) ومش مُصدَّرة ولا مذكورة في الملف');
N.ok(!/reviewGate/.test(srv), '٣) ومفيش أي نداء ليها في السيرفر (كانت ميتة فعلًا)');
N.ok(/reviewCodeOk/.test(twofa), '٤) فحص الكود الثابت (reviewCodeOk) باقي زي ما هو — مش سلوك مسار الدخول');
N.ok(/review_account/.test(twofa) && /review_account/.test(srv), '٥) دعم الحساب التجريبي (review_account) لسه موجود في الاتنين');
N.ok(/_skipLoginCode/.test(srv), '٦) سلوك الدخول للحساب التجريبي زي ما هو (_skipLoginCode) — مفيش تغيير سلوك');
N.ok(!/"حساب تجريبي":"Demo account"/.test(en), '٧) مفتاح الترجمة غير المستخدم «حساب تجريبي» اتشال');
N.ok(!/حساب تجريبي/.test(app), '٨) ومكانش مستخدم في أي شاشة أصلًا (تأكيد إنه كان ميت)');
N.ok(!/TEST_FILTER_TABLES = \[[^\]]*'users'/.test(dbjs), '٩) تصحيح سبب الشيت: users مش من جداول فلتر التيست');
N.ok(/TEST_FILTER_TABLES = \['operations', 'places', 'trucks', 'drivers', 'offers', 'parties'\]/.test(dbjs), '١٠) الفلتر زي ما هو على الجداول التشغيلية بس');

N.done();
