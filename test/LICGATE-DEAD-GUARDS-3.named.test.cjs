'use strict';
// test/LICGATE-DEAD-GUARDS-3.named.test.cjs — تلات حراس أمان كانوا مصدّرين وصفر نداءات
//   driverFaceApproved · truckLicenceApproved · truckInsuranceApproved
//   الحالة كانت محسوبة جوّه licgate بس، فمفيش شاشة أو مسار يقدر يسأل عنها.
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('licdead');
const D = require('../db');
const L = require('../licgate');

const root = path.join(__dirname, '..');
const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// ١) التلاتة لسه مصدّرين
H.ok('LICGATE-DEAD-3 · التلاتة مصدّرين', /driverFaceApproved, truckLicenceApproved, truckInsuranceApproved/.test(src('licgate.js')));

// ٢) ومستعملين من برّه ملفهم فعلًا (ده اللي كان ناقص)
const others = fs.readdirSync(root).filter((f) => f.endsWith('.js') && f !== 'licgate.js' && !f.startsWith('test'));
const callers = others.filter((f) => /truckLicenceApproved|truckInsuranceApproved|driverFaceApproved/.test(src(f)));
H.ok('LICGATE-DEAD-3 · في ملف تاني بيناديهم', callers.length >= 1, callers);

// ٣) تقرير licgate بقى بيرجّع حالة كل سواق وعربية
H.ins('trucks', { code: 'TR-LIC', head_plate: 'س ص ١٢٣', status: 'متاحة', approval: 'معتمد', supplier: 'OW-L' });
H.ins('drivers', { code: 'DRV-LIC', name: 'سواق الرخصة', phone: '01000000777', status: 'نشط', approval: 'معتمد', supplier: 'OW-L' });
const rep = L.report();
H.ok('LICGATE-DEAD-3 · التقرير فيه faces', Array.isArray(rep.faces), typeof rep.faces);
H.ok('LICGATE-DEAD-3 · التقرير فيه trucks بحالة الرخصة والتأمين', Array.isArray(rep.trucks) && rep.trucks.every((t) => 'licence_ok' in t && 'insurance_ok' in t), rep.trucks && rep.trucks[0]);
H.ok('LICGATE-DEAD-3 · عدّادات الناقص موجودة', typeof rep.faces_missing === 'number' && typeof rep.trucks_licence_missing === 'number', { f: rep.faces_missing, l: rep.trucks_licence_missing });

// ٤) الحالة بترجع boolean مش undefined
H.ok('LICGATE-DEAD-3 · truckLicenceApproved بترجع boolean', typeof L.truckLicenceApproved('TR-LIC') === 'boolean', typeof L.truckLicenceApproved('TR-LIC'));
H.ok('LICGATE-DEAD-3 · truckInsuranceApproved بترجع boolean', typeof L.truckInsuranceApproved('TR-LIC') === 'boolean', typeof L.truckInsuranceApproved('TR-LIC'));
H.ok('LICGATE-DEAD-3 · driverFaceApproved بترجع boolean', typeof L.driverFaceApproved('DRV-LIC') === 'boolean', typeof L.driverFaceApproved('DRV-LIC'));

// ٥) وحراس مش موجودة = false مش انفجار
H.ok('LICGATE-DEAD-3 · كود مش موجود ⇒ false مش انفجار', L.truckLicenceApproved('NO-SUCH') === false && L.driverFaceApproved('NO-SUCH') === false);

H.done();
