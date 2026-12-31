'use strict';
// test/DRIVER-VERIFY-LOG-DEAD.named.test.cjs — أثر بدء النقلة (سيلفي + وقت + إحداثيات) بيتسجل
//   العيب: drvgate.logStart كانت مكتوبة ومصدّرة و**صفر نداءات** — الأثر ماكانش بيتسجل خالص،
//   والتحقق موجود عند الإسناد بس (assigngate).
//   التيست بيمشي على db.js الحقيقي وبيسجّل وصول السواق للتحميل زي التطبيق بالحرف.
const H = require('./_evharness').boot('drvlog');
const D = require('../db');
const DG = require('../drvgate');
DG.cfg && DG.cfg();

H.ins('parties', { code: 'OW-DRV', name: 'مالك السواق', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000000901' });
H.ins('drivers', { code: 'DRV-LOG', name: 'سواق الأثر', phone: '01000000902', status: 'نشط', approval: 'معتمد', supplier: 'OW-DRV' });
H.ins('operations', { code: 'OP-DRVLOG', status: 'جاري التنفيذ', start_date: '2026-12-20', driver: 'DRV-LOG', truck: 'TR-DRV', from_place: 'القاهرة', to_place: 'الجيزة' });

// ١) الدالة بقت بتتسجل فعلًا عند وصول التحميل
const o = D.db.prepare("SELECT * FROM operations WHERE code='OP-DRVLOG'").get();
DG.logStart(o, { lat: 30.0444, lon: 31.2357, selfieDoc: 'docs/selfie-1.jpg', byUser: 'drv_user' });
const row = D.db.prepare("SELECT * FROM driver_verify_log WHERE op='OP-DRVLOG' ORDER BY id DESC LIMIT 1").get();
H.ok('DRIVER-VERIFY-LOG · الأثر اتسجل للنقلة', !!row && row.op === 'OP-DRVLOG', row && row.op);
H.ok('DRIVER-VERIFY-LOG · الوقت متسجل', !!row && !!row.at, row && row.at);
H.ok('DRIVER-VERIFY-LOG · الإحداثيات متسجلة', !!row && Math.abs(Number(row.lat) - 30.0444) < 1e-6 && Math.abs(Number(row.lon) - 31.2357) < 1e-6, row && { lat: row.lat, lon: row.lon });
H.ok('DRIVER-VERIFY-LOG · السيلفي مربوط بالنقلة', !!row && row.selfie_doc === 'docs/selfie-1.jpg', row && row.selfie_doc);
H.ok('DRIVER-VERIFY-LOG · مين سجّله متسجل', !!row && row.by_user === 'drv_user', row && row.by_user);
H.ok('DRIVER-VERIFY-LOG · النوع «بدء نقلة»', !!row && /بدء نقلة/.test(String(row.note || '')), row && row.note);

// ٢) التركيب: driver.js بيناديها على مسار وصول التحميل (اللي بيبدأ النقلة)
const fs = require('fs'), path = require('path');
const drv = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
H.ok('DRIVER-VERIFY-LOG · مسار arrive-load بينادي logStart', /arrive-load[\s\S]{0,2500}logStart/.test(drv));
H.ok('DRIVER-VERIFY-LOG · بينادي بالوقت والإحداثيات والسيلفي', /logStart\(o2, \{ lat: \(\+b\.lat \|\| null\), lon: \(\+b\.lng \|\| null\), selfieDoc: _selfie/.test(drv));

// ٣) ومابقتش في قايمة الحراس الميتين
const dead = fs.readFileSync(path.join(__dirname, 'dead-guards-never-wired.test.js'), 'utf8');
H.ok('DRIVER-VERIFY-LOG · اتشالت من قايمة الحراس الميتين', !/^\s*\['drvgate\.js', 'logStart'\]/m.test(dead));

H.done();
