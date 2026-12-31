'use strict';
// PAYREMIND-UTC-DAY — بعد نص الليل بتوقيت القاهرة مرجع التذكيرات هو يوم القاهرة مش يوم UTC. إصلاح 0adc9ff5.
const N = require('./_named')('PAYREMIND-UTC-DAY');
const Real = Date; const AT = Real.parse('2026-12-25T22:30:00Z'); // = 26 ديسمبر ٠٠:٣٠ القاهرة
global.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(AT); } static now() { return AT; } };
N.boot();
const o = N.req('payremind').overview();
N.ok(o.date === '2026-12-26', 'مرجع التذكيرات = يوم القاهرة 2026-12-26', o.date);
N.done();
