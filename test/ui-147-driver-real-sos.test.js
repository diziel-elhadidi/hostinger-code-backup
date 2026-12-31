'use strict';
// UI-147: استغاثة حقيقية من ويب السواق (driver/sos) — مش لينك واتساب بس.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const srv = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
const i = app.indexOf('function sosBox(d, t)');
const box = i >= 0 ? app.slice(i, app.indexOf('\nasync function driverApp()', i)) : '';

console.log('UI-147 — استغاثة حقيقية على الويب');
t(i >= 0, 'فيه صندوق استغاثة في شاشة السواق');
t(/api\('driver\/sos', \{ method: 'POST'/.test(box), 'الزرار بيبعت استغاثة على driver/sos الحقيقي (نفس اللي بيستخدمه تطبيق الشريك)');
t(/navigator\.geolocation\.getCurrentPosition/.test(box), 'بيبعت الموقع مع الاستغاثة');
t(/driver\/sos\/ping/.test(box) && /60000/.test(box), 'بيحدّث الموقع كل دقيقة لحد ما الاستغاثة تتقفل');
t(/api\('driver\/sos'\)\.then/.test(box), 'لو فيه استغاثة مفتوحة بيوريك حالتها أول ما تفتح الشاشة');
t(/askConfirm\('تبعت استغاثة/.test(box), 'فيه تأكيد قبل الإرسال (مش ضغطة بالغلط)');
t(/waButton\(d\.whatsapp/.test(box), 'لينك الواتساب فضل كبديل (مفيش ميزة اتشالت)');
t(/sosBox\(d, t\)/.test(app), 'الصندوق ظاهر في شاشة السواق نفسها');
t(/require\('\.\/drvsos'\)\.create/.test(srv), 'السيرفر لسه بيعمل تنبيه + حادث + توزيع (زي ما هو)');
t(/drvsos-ping/.test(srv), 'مسار تحديث الموقع لسه شغال');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
