'use strict';
// test/ui-017.test.js — UI-017
// العيب: الزرار بينادي driver/arrive-load ومفيش المسار ⇒ خطأ دائم، ووقت الوصول (أساس حساب العطلة) مش بيتسجل.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const DRV = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

ok(/p\[1\] === 'arrive-load' && method === 'POST'/.test(DRV), 'المسار driver/arrive-load بقى موجود على السيرفر');
ok(/load_arrived_at: _at/.test(DRV), 'بيكتب load_arrived_at (نفس العمود اللي حساب العطلة بيقراه)');
ok(/load_time_source: 'driver_web'/.test(DRV), 'مصدر الوقت متسجل (dwell بيفرّق بين المصادر)');
ok(/load_arrived_at\) return send\(res, 200, \{ ok: true, already: true/.test(DRV), 'الضغط مرتين مش بيغيّر الوقت المسجل');
ok(/هذه الرحلة ليست على حسابك/.test(DRV), 'سواق تاني مايقدرش يسجل وصول على رحلة مش بتاعته');
ok(/load_arrived_at: o\.load_arrived_at \|\| null/.test(DRV), 'tripView بترجّع الوقت عشان الشاشة تعرف إنه متسجل');
ok(/api\('driver\/arrive-load'/.test(APP), 'الواجهة لسه بتنادي نفس المسار اللي بقى موجود');

console.log('\nui-017: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
