'use strict';
// test/trip-08-who-moves.test.js — TRIP-08 «تم التحميل»
// الشيت بيحط السطر server.js:756 في «إيه الناقص». التيست ده بيثبّت **نية البند المقروءة من الكود**:
// البدء (تم التحميل / في الطريق) لمدير النظام **أو السائق من تطبيقه** — مش للمكتب.
// اللي ناقص فعلاً حسب معيار الإقفال: السواق مابيقدرش يعلّم «تم التحميل» لأن القبول (driver/ops/:code/accept)
// مش موجود في باندل الشريك، وdriver.js:193 بيقفل كل مرحلة من غير driver_ok='نعم'.
// التيست ده بيمنع إن حد «يصلّح» server.js:756 ويفتحها للمكتب بحجة إنها عيب.
const fs = require('node:fs'), path = require('node:path');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const DRV = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) النية مكتوبة في الكود
ok(/من يحرّك الرحلة: البدء \(تحميل \/ في الطريق\) لمدير النظام أو السائق من تطبيقه/.test(SRV),
  'التعليق في server.js بيقول النية: البدء لمدير النظام أو السائق من تطبيقه');

// ٢) القاعدة مفروضة زي ما النية بتقول
const rule = SRV.split('\n').find((l) => l.includes("['تم التحميل', 'في الطريق'].includes(to) && r !== 'admin'")) || '';
ok(!!rule, 'القاعدة موجودة: المكتب ممنوع من «تم التحميل»/«في الطريق»');
ok(/throw forbid\('بدء الرحلة وتحريكها للسائق من تطبيقه أو لمدير النظام فقط'\)/.test(rule), 'رسالة المنع واضحة ومكتوب فيها الطريق المسموح', rule.trim().slice(0, 120));
ok(!/includes\(r\)/.test(rule), 'القاعدة مش بتسمح بقايمة أدوار مكتب — أدمن أو لا');

// ٣) طريق السواق موجود فعلاً — يعني المنع مش طريق مسدود
ok(/p\[1\] === 'ops' && p\[2\] && p\[3\] === 'accept'/.test(DRV), 'السواق عنده مسار قبول الرحلة (driver/ops/:code/accept)');
ok(/String\(cur\.driver_ok \|\| ''\) !== 'نعم'/.test(DRV), 'driver.js بيقفل المراحل لحد قبول السواق (driver_ok=نعم)');
ok(/لازم تقبل الرحلة الأول/.test(DRV), 'رسالة السواق بتقول له يعمل إيه');

// ٤) المسارين متسقين: المكتب بيبدأ، والسواق بيبدأ — ومفيش طرف تالت
ok(!/to === 'تم التحميل'[\s\S]{0,200}(operations|ops_mgr)/.test(rule), 'مفيش دور مكتب مسموح بيه في القاعدة');

console.log('\ntrip-08-who-moves: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
