'use strict';
// UI-189: كارت السائق في التتبع (بيانات آمنة) وأسئلة SEO متوافقة مع «تتبع بدون تسجيل دخول».
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const pb = fs.readFileSync(path.join(__dirname, '..', 'pubtrack.js'), 'utf8');
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
console.log('UI-189 — كارت السائق ونص الأسئلة');
// ٢٨ ديسمبر (TRACK-TIMELINE-API-PLATE): اللوحة بقت مشروطة بـ«تم الاتفاق» — الكارت نفسه زي ما هو
t(/out\.driver = first \?/.test(pb), 'الرد فيه كارت سائق (اسم أول)');
t(/agreed \? \{ name: first, truck_plate/.test(pb), 'لوحة العربية في الكارت بس بعد «تم الاتفاق»');
t(!/phone/.test(pb.slice(pb.indexOf('out.driver'), pb.indexOf('out.driver') + 400)), 'مفيش رقم تليفون في بيانات السائق (بيانات شخصية)');
t(/split\(\/\\s\+\/\)\[0\]/.test(pb), 'الاسم الأول بس مش الاسم الكامل');
t(/out\.live/.test(pb) && /out\.path/.test(pb), 'live وpath موجودين (زي UI-187)');
t(!/بعد ما تسجّل دخولك بحسابك/.test(seo), 'نص الأسئلة مابقاش يقول لازم تسجيل دخول للتتبع');
t(/من غير تسجيل دخول/.test(seo), 'النص بيقول التتبع متاح من غير تسجيل دخول');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
