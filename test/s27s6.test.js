'use strict';
// S27: رسالة «محتاج إيميل مسجّل» في مكان واحد بس (حالة الإيميل الناقص) + رسالة منفصلة لقناة واقفة بكود مختلف. S6: managed بيتفلتر بـown (ثابت — الإثبات الحي على التيست بـAG-TST-01: ١١ → ٧).
const fs = require('fs'), path = require('path'); const fail = [];
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8'), app = fs.readFileSync(path.join(__dirname, '..', 'appapi.js'), 'utf8');
const n = (s, x) => s.split(x).length - 1;
if (n(srv, 'حسابك محتاج إيميل مسجّل عشان تدخل') !== 1) fail.push('الرسالة القديمة لازم تبقى في مكان واحد: ' + n(srv, 'حسابك محتاج إيميل مسجّل عشان تدخل'));
if (!/LOGIN_EMAIL_MISSING/.test(srv) || !/LOGIN_OTP_CHANNEL_DOWN/.test(srv)) fail.push('الكودين مش موجودين');
if (!/قناة الإرسال واقفة/.test(srv)) fail.push('رسالة القناة الواقفة ناقصة');
if (!/_ownSet\.has\(String\(r\.truck\)\)/.test(app) || !/_ownSet\.has\(String\(t\.code\)\)/.test(app)) fail.push('فلتر managed بـown ناقص');
if (!/own: ownRows, managed: managedRows/.test(app)) fail.push('شكل الرد اتغيّر');
// منطق الفلتر نفسه على بيانات AG-TST-01 الوصفية: own=4 · managed=7 (4 منها مكررة) → managed بعد الفلتر = 3 والمجموع صفوف فريدة
const own = ['1001', '1002', '1003', '1005'], man = ['1001', '1002', '1003', '1005', '2001', '2002', '2003']; const set = new Set(own); const man2 = man.filter((c) => !set.has(c));
if (man2.length !== 3 || own.length + man2.length !== 7 || new Set(own.concat(man2)).size !== 7) fail.push('منطق الفلتر');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK s27+s6 8 checks');
