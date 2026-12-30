'use strict';
// ============================================================================
// test/uj-price-vis.test.js — UJ-RC-PRICE: السعر غير المعتمد مايوصلش للعميل
//
// قرار محمد ٢٢ ديسمبر ٢٠٢٦: «سعر مش معتمد: مايظهرش للعميل».
// الاختبار ده بيثبت **الظهور** (السعر مش موجود في رد العميل أصلًا)، مش «العميل بيترفض».
// قبل الإصلاح: مفيش منع على تحويل العرض لـ«مرسل للعميل» — العميل ياخد «تم إرسال عرض
// السعر» من غير رقم، والطلب يوصله قبل ما حد يعتمده. والقاعدة كانت مكتوبة مرتين في الكود.
//   node test/uj-price-vis.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let PV = null; try { PV = require('../pricevis'); } catch (e) { PV = null; }
ok(!!PV, 'موديول pricevis موجود (مصدر واحد لقاعدة الظهور والمنع)');
if (!PV) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// ---------- ١) الظهور: السعر مش موجود في رد العميل ----------
const pending = { code: 'T-1', status: 'مرسل للعميل', approval: 'بانتظار الموافقة', price: 15000, market: 'نعم' };
const rejected = { code: 'T-2', status: 'مرسل للعميل', approval: 'مرفوض', price: 15000, market: 'نعم' };
const approved = { code: 'T-3', status: 'مرسل للعميل', approval: 'معتمد', price: 15000, market: 'نعم' };

ok(PV.visibleToClient(pending) === false, 'عرض بانتظار الموافقة: السعر مش ظاهر للعميل خالص');
ok(PV.visibleToClient(rejected) === false, 'عرض مرفوض: السعر مش ظاهر للعميل');
ok(PV.visibleToClient(approved) === true, 'عرض معتمد ومرسل للعميل: السعر ظاهر (زي ما كان)');
ok(PV.visibleToClient({ status: 'قيد التسعير', approval: 'معتمد', price: 15000 }) === false, 'عرض لسه بيتسعّر: مفيش سعر للعميل');
ok(PV.visibleToClient({ status: 'مرسل للعميل', price: 15000 }) === true, 'سجل قديم قبل نظام الموافقات (حقل فاضي) بيفضل زي ما كان');
ok(PV.visibleToClient(null) === false, 'مفيش عرض = مفيش سعر');

// سوق عروض الموردين بسعر العميل
ok(PV.marketVisible(pending) === false, 'سوق العروض: عرض غير معتمد = مفيش عروض بسعر العميل');
ok(PV.marketVisible({ market: 'نعم', approval: 'معتمد' }) === true, 'سوق العروض: معتمد = العروض ظاهرة');

// ---------- ٢) المنع: العرض غير المعتمد مايتعرضش على العميل من الأساس ----------
const b1 = PV.sendBlocked(pending, 'مرسل للعميل');
ok(b1.blocked === true, 'تحويل «بانتظار الموافقة» ← «مرسل للعميل» ممنوع');
ok(b1.why === 'OFFER_PENDING', 'السبب: العرض لسه بانتظار الاعتماد');
ok(typeof b1.message === 'string' && b1.message.length > 20, 'الرسالة بتشرح للموظف إن العميل مايستلمش سعر غير معتمد');
ok(PV.sendBlocked(pending, 'تفاوض').blocked === true, 'تحويل «بانتظار الموافقة» ← «تفاوض» ممنوع');
ok(PV.sendBlocked(rejected, 'مرسل للعميل').why === 'OFFER_REJECTED', 'العرض المرفوض: سبب مختلف (مرفوض مش معلّق)');
ok(PV.sendBlocked(approved, 'مرسل للعميل').blocked === false, 'العرض المعتمد يتحول عادي — الشغل مااتقفلش');
ok(PV.sendBlocked(pending, 'قيد التسعير').blocked === false, 'باقي التحويلات الداخلية مااتقفلتش');
ok(PV.sendBlocked(pending, 'تم الاتفاق').blocked === false, '«تم الاتفاق» ليه منعه الخاص (server.js:1056) — مش هنا');

// ---------- ٣) الربط الفعلي في الكود ----------
const PORTAL = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
ok(PORTAL.includes("require('./pricevis').visibleToClient(f)) r.price"), 'portal.js: السعر في رد العميل بيمر على pricevis.visibleToClient');
ok(!/\['مرسل للعميل', 'تفاوض', 'تم الاتفاق'\]\.includes\(f\.status\) && AP\.isApproved\(f\)\) r\.price/.test(PORTAL), 'portal.js: نسخة القاعدة القديمة اتشالت (مفيش قاعدتين متفرقتين)');

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(SRV.includes("require('./pricevis').sendBlocked({ approval: apv }, out.status)"), 'server.js: التحويل لـ«مرسل للعميل»/«تفاوض» بيمر على pricevis.sendBlocked');
ok(/if \(_pv\.blocked\) throw bad\(_pv\.message\)/.test(SRV), 'server.js: المنع بيرمي خطأ للموظف بدل ما يعدي');

const Q = fs.readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
ok(/!AP\.isApproved\(f\)\) return null/.test(Q), 'quotes.js: سوق العروض لسه مقفول على العرض غير المعتمد');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
