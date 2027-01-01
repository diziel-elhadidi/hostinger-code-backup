'use strict';
// UI-212: مفيش طلب إذن إشعارات ولا صوت/اهتزاز ترحيب من أول ضغطة من غير شرح.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = app.indexOf('async function pushAuto()');
const auto = i >= 0 ? app.slice(i, app.indexOf('function pushAutoGesture', i)) : '';
console.log('UI-212 — مفيش إذن أو ترحيب من أول ضغطة');
t(i >= 0, 'لقيت دالة التفعيل التلقائي للإشعارات');
t(!/await Notification\.requestPermission\(\)/.test(auto), 'pushAuto مابقاش يطلب إذن من غير ضغطة صريحة');
t(/return;/.test(auto), 'الطلب التلقائي بقى بيخرج بدل ما يسأل');
t(/Notification\.requestPermission\(\)/.test(app), 'طلب الإذن لسه موجود في مسار التفعيل اليدوي (مفيش ميزة اتشالت)');
t(!/document\.addEventListener\('pointerdown', sndHello\)/.test(app), 'مفيش تشغيل لصوت الترحيب من أول ضغطة');
t(/function truckSound\(force\)/.test(app), 'صوت الإشعارات نفسه زي ما هو');
t(/ممنوع|مفيش ترحيب|مفيش طلب/.test(app), 'القرار مكتوب في التعليق');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
