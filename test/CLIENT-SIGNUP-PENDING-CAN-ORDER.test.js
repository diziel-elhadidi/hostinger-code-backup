'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SIGNUP-PENDING-CAN-ORDER:
// التسجيل بيدي «بانتظار المراجعة» — والعميل بيدخل ويعمل أول طلب، ومفيش «الحساب موقوف».
// الشريط لازم يبان على شاشته، والطلب الأول يبقى متاح قبل التفعيل.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-SIGNUP-PENDING-CAN-ORDER');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

N.ok(/pending_review/.test(portal) && /pending_review_msg/.test(portal), '١) [بنيوي] السيرفر بيرجّع pending_review ورسالة المراجعة', '');
N.ok(/حسابك تحت المراجعة — تقدر تعمل طلبك الأول/.test(portal), '٢) [بنيوي] نص الرسالة بيقول إنه يقدر يعمل طلبه الأول');
N.ok(/dz-pending-review/.test(app), '٣) [بنيوي] الواجهة بترسم شريط المراجعة');
N.ok(/حسابك تحت المراجعة — جهّز طلبك وهيتنفذ أول ما نراجع الورق/.test(app), '٤) [بنيوي] شاشة المتقدّم فيها الشريط بنص واضح');
N.ok(/اطلب أول نقلة/.test(app) && /d\.can_request/.test(app), '٥) [بنيوي] زرار «اطلب أول نقلة» متاح للمتقدّم قبل التفعيل');
N.ok(/حسابك تحت المراجعة/.test(app) && !/الحساب موقوف/.test(app), '٦) [بنيوي] مفيش «الحساب موقوف» في مسار العميل الجديد');
const OB = fs.readFileSync(path.join(ROOT, 'onboard.js'), 'utf8');
N.ok(/PARTY-NOT-DISABLED/.test(OB), '٧) [بنيوي] الطرف بيفضل نشط عشان مفيش «الحساب موقوف» (مواصفة وكيل النشر)');
N.done();
