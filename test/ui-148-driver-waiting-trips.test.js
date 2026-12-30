'use strict';
// UI-148: رحلات مستنية قبول السواق تظهر بزرار قبول/رفض، مش مدفونة في «السابقة».
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const drv = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
const i = app.indexOf('function waitingTripsBox(d)');
const box = i >= 0 ? app.slice(i, app.indexOf('\nasync function driverApp()', i)) : '';

console.log('UI-148 — رحلة مستنية القبول بتظهر لصاحبها');
t(/waiting: \(\(\) => \{ try \{ return ops\.filter/.test(drv), 'السيرفر بيبعت قايمة «مستنية قبولك» في driver/home');
t(/!TR\.ACTIVE\.includes\(o\.status\)/.test(drv), 'القايمة فيها الرحلات اللي لسه مش جارية (المستنية قبول)');
t(/OA\.view\(o, 'driver', d\.code\)/.test(drv), 'بتستخدم نفس بوابة القبول (OA.view) عشان تعرف مين ليه حق القبول');
t(/\.filter\(\(o\) => o\.accept && o\.accept\.can_act\)/.test(drv), 'بتبعت اللي السواق فعلاً له حق قبوله بس');
t(i >= 0, 'فيه صندوق «رحلات مستنية قبولك» في شاشة السواق');
t(/رحلات مستنية قبولك/.test(box), 'الصندوق معنون بوضوح');
t(/driver\/ops\/' \+ encodeURIComponent\(w0\.code\) \+ '\/accept'/.test(box), 'زرار القبول بيستخدم مسار القبول الموجود');
t(/ok: false, note: n/.test(box), 'زرار الرفض بيبعت السبب للتشغيل');
t(/waitingTripsBox\(d\)/.test(app), 'الصندوق ظاهر في شاشة السواق');
t(/d\.history\.length/.test(app), '«رحلاتك السابقة» فضلت زي ما هي (مفيش ميزة اتشالت)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
