'use strict';
// ============================================================================
// test/BOL-DRIVER-PHONE-SCOPE.test.js — البند: BOL-DRIVER-PHONE-SCOPE
//   الشرط: رقم موبايل السواق بيطبع على **نسخة الناقل** بس (bol.js:1133 — قرار ٢٨ ديسمبر:
//   رقم السواق مش بيطلع للعميل ولا للمستلم)، وباقي نسخ السائق/المالك/الوكيل بتاخد تخطيط الناقل.
//   الفحص على دالة الطباعة الحقيقية bol.printHtml(bol, copyKey) لكل نسخة من نسخ البوليصة.
//   node test/BOL-DRIVER-PHONE-SCOPE.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('drvphone');
const T = H.harness('BOL-DRIVER-PHONE-SCOPE');

B.ins('parties', { code: 'CD-DP', name: 'عميل هاتف السواق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-DP', head_plate: 'ه ت ٥٠٥', type: 'تريلا', status: 'متاحة' });
B.ins('drivers', { code: 'DR-DP', name: 'سواق هاتف', phone: '01000000777', license_no: 'LIC-DP', status: 'نشط' });
B.ins('offers', { code: 'ORD-DP', client: 'CD-DP', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', {
  code: 'OP-DP', driver: 'DR-DP', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', offer: 'ORD-DP', truck: 'TR-DP',
  status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا',
});

const BOL = require('../bol');
const bol = BOL.issue({ opCode: 'OP-DP', snapshot: BOL.buildSnapshot(B.D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-DP'), {}), isTest: false }, 'tester').bol_no;
const row = BOL.getByNo(bol) || BOL.get(bol);
const html = (k) => String(BOL.printHtml(row, k));
const PHONE = '01000000777';

const carrierLayout = ['carrier', 'agent', 'staff', 'internal', 'driver', 'owner'];
const noPhone = ['client', 'receiver'];

T.ok(/01000000777/.test(html('carrier')), 'BOL-DRIVER-PHONE-SCOPE: نسخة الناقل فيها رقم السواق (bol.js:1133)', 'carrier');
for (const k of noPhone) {
  T.ok(html(k).indexOf(PHONE) < 0, 'BOL-DRIVER-PHONE-SCOPE: نسخة «' + k + '» مافيهاش رقم السواق', k);
}
// نسخ السائق/المالك/الوكيل بتاخد تخطيط الناقل ⇒ الرقم موجود فيها
for (const k of carrierLayout.filter((x) => x !== 'carrier')) {
  T.ok(html(k).indexOf(PHONE) >= 0, 'BOL-DRIVER-PHONE-SCOPE: نسخة «' + k + '» بتاخد تخطيط الناقل ففيها الرقم', k);
}
// منع الإيجاب الكاذب: الرقم مش موجود في النسخة العميل بأي شكل (حتى لو الاسم ظهر)
T.ok(html('client').indexOf('01000000777') < 0 && html('receiver').indexOf('01000000777') < 0, 'BOL-DRIVER-PHONE-SCOPE: صفر ظهور للرقم في النسختين المحجوبتين', 'client+receiver');

T.done();
