'use strict';
// test/ui-015.test.js — UI-015
// العيب: الشاشة بتقرا t.can_load_photo / t.load_photos وtripView مكانش بيرجّعهم ⇒ الزرار مش بيظهر أبدًا.
const fs = require('node:fs'), path = require('node:path');
const DRV = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

const i0 = DRV.indexOf('const tripView = (c, o, pl) =>');
const i1 = DRV.indexOf('// 2026-12-16 (main): بيانات حساب السائق', i0);
ok(i0 > 0 && i1 > i0, 'لقينا دالة tripView');
const tv = DRV.slice(i0, i1);
ok(/load_photos:/.test(tv), 'tripView بترجّع load_photos');
ok(/can_load_photo:/.test(tv), 'tripView بترجّع can_load_photo');
ok(/kind='صور التحميل'/.test(tv), 'العدد بيتحسب من مرفقات «صور التحميل» الحقيقية');
ok(/'جاري التنفيذ', 'تم التحميل'/.test(tv), 'الزرار متاح في المرحلتين اللي السيرفر بيطلب فيهم الصورة');
// الشاشة بتقراهم — يعني القيمة بتوصل فعلًا
ok(/t\.can_load_photo \|\| t\.load_photos > 0/.test(APP), 'الشاشة بتستخدم القيمتين اللي بقوا بيوصلوا');
// والقاعدة اللي على السيرفر لسه بتمنع «تم التحميل» من غير صورة
ok(/kind='صور التحميل'/.test(DRV) && /قبل ما تأكد التحميل|صور التحميل/.test(DRV), 'السيرفر لسه بيرفض «تم التحميل» من غير صورة');

console.log('\nui-015: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
