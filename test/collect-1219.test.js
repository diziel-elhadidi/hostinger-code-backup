'use strict';
// ============================================================================
// حالات السداد والمطالبة (قرار محمد ١٩ ديسمبر ٢٠٢٦، عبر main):
// مدفوع · جزئي · لم يدفع · متأخر · موقوف — محسوبة من المبالغ وتاريخ الاستحقاق، مش إدخال يدوي.
// + مسؤول مطالبة + إشعار قبل الميعاد + إشعار تأخير + مهل تصعيد (تذكير ← تأخير ← تحذير ← إيقاف).
//   node test/collect-1219.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const fs = require('node:fs'); const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const C = require('../collect');
const SRC = R('collect.js'), SRV = R('server.js');

// ---- الحالات ----
const T = '2026-12-19';
const mk = (o) => Object.assign({ amount: 1000, paid: 0, remaining: 1000, due: '2026-12-31' }, o);
ok(C.statusOf(mk({ paid: 1000, remaining: 0 }), T, false).status === 'مدفوع', 'مدفوع: اتسدد بالكامل');
ok(C.statusOf(mk({ paid: 400, remaining: 600 }), T, false).status === 'جزئي', 'جزئي: اتدفع جزء والباقي لسه قبل الميعاد');
ok(C.statusOf(mk({}), T, false).status === 'لم يدفع', 'لم يدفع: مفيش أي دفعة والميعاد لسه');
const late = C.statusOf(mk({ due: '2026-12-05' }), T, false);
ok(late.status === 'متأخر', 'متأخر: عدّى الميعاد ومفيش سداد');
ok(late.days_late === 14, 'عدد أيام التأخير محسوب من تاريخ الاستحقاق', String(late.days_late));
ok(C.statusOf(mk({}), T, true).status === 'موقوف', 'موقوف: العميل موقوف الخدمة');
ok(C.statusOf(mk({ paid: 1000, remaining: 0 }), T, true).status === 'مدفوع', 'الفاتورة المدفوعة تفضل مدفوعة حتى لو العميل موقوف');

// ---- مهل التصعيد ----
ok(C.stageOf(0, 3) === 'تذكير', 'قبل الميعاد: تذكير');
ok(C.stageOf(1, 0) === 'تأخير', 'أول يوم تأخير: تأخير');
ok(C.stageOf(7, 0) === 'تحذير', '٧ أيام تأخير: تحذير');
ok(C.stageOf(14, 0) === 'إيقاف', '١٤ يوم تأخير: إيقاف');
ok(C.stageOf(-2, 0) === '', 'ميعاد لسه بعيد ومفيش تذكير مفعّل: مفيش مرحلة');

// ---- البنية ----
ok(/collect_owner/.test(SRC) && /collect_stop/.test(SRC), 'مسؤول مطالبة ووقف الخدمة على العميل');
ok(/UNIQUE\(party, invoice, cur, stage, due\)/.test(SRC), 'سجل المطالبات بيمنع تكرار نفس الإشعار لنفس الفاتورة والمرحلة');
ok(/statusOf\(iv, today, stopped\)/.test(SRC), 'الحالة بتتحسب من المبالغ وتاريخ الاستحقاق، مش من عمود يدوي');
ok(/blockReason/.test(SRC) && /تجاوز حد الائتمان/.test(SRC), 'بوابة الطلبات الجديدة بتقرأ الوقف/التجاوز/التأخر');
// ---- بند ٥: سقف ائتمان وأيام سداد وإيقاف أوتوماتيك + تجاوز المدير ----
ok(C.creditCheck({ limit: 100000, due: 120000, maxDays: 0 }).blocked === true, 'تجاوز حد الائتمان: الطلبات الجديدة موقوفة');
ok(/تجاوز حد الائتمان/.test(C.creditCheck({ limit: 100000, due: 120000 }).why), 'سبب الإيقاف مكتوب');
ok(C.creditCheck({ limit: 100000, due: 50000, maxDays: 14 }).blocked === true, 'تأخر ١٤ يوم: إيقاف');
ok(C.creditCheck({ limit: 100000, due: 50000, maxDays: 13 }).blocked === false, 'تأخر ١٣ يوم: لسه مفتوح');
ok(C.creditCheck({ limit: 0, due: 999999, maxDays: 0 }).blocked === false, 'عميل من غير حد ائتمان محدد: مش بيتوقف بالتجاوز');
ok(C.creditCheck({ limit: 100000, due: 0, maxDays: 0, stopped: true, stop_reason: 'قرار' }).blocked === true, 'الوقف اليدوي بيمنع برضه');
ok(/credit_override/.test(SRV) && /credit_override/.test(R('portal.js')) === false, 'تجاوز الإيقاف للمدير بسبب مسجل في مسار الستاف، والعميل مالوش تجاوز');
ok(/blockReason\(party\.code\)/.test(R('portal.js')), 'طلب العميل الجديد بيتفحص بالإيقاف الأوتوماتيك');

// ---- بند ٢: منع صرف المورد قبل إثبات التسليم ----
ok(C.supplierPayBlock({ code: 'OP-1', _pod: 0 }).blocked === true, 'نقلة من غير إثبات تسليم: الصرف ممنوع');
ok(C.supplierPayBlock({ code: 'OP-1', _pod: 2 }).blocked === false, 'نقلة عليها إثبات تسليم: الصرف مسموح');
ok(/قبل رفع إثبات التسليم/.test(C.supplierPayBlock({ code: 'OP-9', _pod: 0 }).why), 'رسالة المنع بتقول السبب');
ok(/supplierPayBlock/.test(SRV) && /spay_prepod_override/.test(SRV), 'حارس الصرف متوصل على مسار الدفتر (سداد لمورد) مع مسار استثناء مسجل');
ok(/if \(!o\._pod\) throw bad\('إثبات تسليم البوليصة غير مرفوع/.test(SRV), 'مسار اعتماد التسوية بيمنع برضه قبل إثبات التسليم');
ok(/\+o\._pod > 0/.test(R('agent.js')), 'عمولة الوكيل مربوطة بإثبات التسليم كمان');
ok(/require\('\.\/collect'\)\.route/.test(SRV), 'مسارات التحصيل متوصلة في السيرفر');
ok(/collect'\)\.start/.test(R('hostinger.js')), 'المسح اليومي بيتشغّل مع الإقلاع');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
