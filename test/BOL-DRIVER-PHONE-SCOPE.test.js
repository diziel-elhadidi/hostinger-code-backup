'use strict';
// ============================================================================
// BOL-DRIVER-PHONE-SCOPE — قرار محمد ٢٨ ديسمبر ٢٠٢٦: هاتف السائق على البوليصة
//   يظهر لأطراف مقدّمي الخدمة بس (نسخة الناقل)، ومابيظهرش في نسخة السواق ولا نسخة العميل.
//   node test/BOL-DRIVER-PHONE-SCOPE.test.js
// ============================================================================
const N = require('./_named')('BOL-DRIVER-PHONE-SCOPE');
const D = N.boot();
const B = N.req('bol');

const PHONE = '01000000099';
const bol = B.issue({ opCode: 'OP-PH-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'الغردقة' }, cargo: { desc: 'سيراميك', tons: 18 }, truck: { plate: 'ABC-123', driver: { name: 'سواق إثبات', phone: PHONE, license_no: 'L-1' } }, money: { client_total: 90000 } }, isTest: true }, 'mohamed');
const full = B.get(bol.id);

let driver = '', carrier = '', client = '';
try { driver = B.printHtml(full, 'driver', { gate: false }) || ''; } catch (e) { driver = ''; }
try { carrier = B.printHtml(full, 'carrier', { gate: false }) || ''; } catch (e) { carrier = ''; }
try { client = B.printHtml(full, 'client', { gate: false }) || ''; } catch (e) { client = ''; }

N.ok(driver.length > 500, 'نسخة السواق بتتطبع فعلًا', 'طول المخرج: ' + driver.length);
N.ok(carrier.length > 500, 'نسخة الناقل بتتطبع فعلًا', 'طول المخرج: ' + carrier.length);
N.ok(client.length > 500, 'نسخة العميل بتتطبع فعلًا', 'طول المخرج: ' + client.length);
N.ok(!client.includes(PHONE), 'نسخة العميل من غير هاتف السائق (قرار ٢٨ ديسمبر)');
N.ok(carrier.includes(PHONE), 'نسخة الناقل فيها هاتف السائق');
if (typeof N.done === 'function') N.done();
