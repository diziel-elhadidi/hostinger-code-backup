'use strict';
// test/uj-client-16-rating.test.js — 2026-12-22 · UJ-CLIENT-16 (إثبات قفل)
// الشيت كان كاتب «ناقص». التحقق: التقييم بعد الرحلة موجود وكامل — الكيان + الراوتين + الشاشة.
// الكود من f18b6d55 (سنيبشوت ١٣ ديسمبر). التيست ده بيقفل البند وبيمنع رجوعه.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const tw = read('twoway.js'), app = read('public/app.js'), srv = read('server.js');

// ١) الكيان والقواعد
ok(tw.indexOf('CREATE TABLE IF NOT EXISTS trip_ratings') > 0, 'جدول trip_ratings موجود');
// PENDING-MSG-ID: رقم رسالة محمد لقرار UJ-TWOWAY-FINAL لسه ما وصلش (main بيبعته).
// UJ-TWOWAY-FINAL (047fe9c8، قرار ٢٠٢٦-١٢-٢٢): التقييم نهائي بعد الإرسال — نافذة الـ٤٨ ساعة اتشالت
// والاعتراض طريقه شكوى منفصلة (test/uj-twoway-ratings.test.js بيثبت الـ409).
// البند UJ-CLIENT-16 نفسه — التقييم موجود وكامل — ما اتغيرش، فالتثبيت اتحوّل للقاعدة الحالية.
ok(/const EDIT_HOURS = 0/.test(tw), 'التقييم نهائي — مفيش نافذة تعديل (EDIT_HOURS = 0)');
ok(/WINDOW_DAYS/.test(tw), 'مدة فتح التقييم (١٤ يوم) معرّفة');
ok(tw.indexOf("e.status = 409") > 0 && tw.indexOf("e.code = 'RATING_FINAL'") > 0, 'محاولة التعديل بعد الإرسال = 409 RATING_FINAL');

// ٢) الراوتين
ok(tw.indexOf("if (method === 'GET' && p[1] === 'trip')") > 0, 'GET /api/twoway/trip موجود');
ok(tw.indexOf("if (method === 'POST' && p[1] === 'rate')") > 0, 'POST /api/twoway/rate موجود');

// ٣) الوصول من حساب البوابة (مش ٤٠٣)
ok(srv.indexOf("'twoway'") > 0, 'البوابة مسموح لها بمسار twoway');

// ٤) الشاشة عند العميل
ok(app.indexOf('function ratingBox(code, side)') > 0, 'صندوق التقييم في الواجهة');
ok(app.indexOf("ratingBox(s.code, 'client')") > 0, 'مركّب في شاشة رحلة العميل');
ok(app.indexOf("api('twoway/rate'") > 0, 'الواجهة بتبعت التقييم');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
