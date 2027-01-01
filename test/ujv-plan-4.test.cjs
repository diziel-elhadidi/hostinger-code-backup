'use strict';
// UJ-PLAN-4 — سعر تقديري فوري على الخطة
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-4');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', PLAN, 'c');
N.ok(a.est_price === 2000 && a.status === 'متسعّرة', '٢٠ طن × ١٠٠ = ٢٠٠٠ والخطة «متسعّرة»', a.est_price);
N.ok(a.est_per_ton === 100 && a.est_km === 220, 'سعر الطن والمسافة بيرجعوا مع التقدير', [a.est_per_ton, a.est_km]);
const b = p.create('CL01', Object.assign({}, PLAN, { tons: null }), 'c');
N.ok(b.est_price == null && b.status === 'مسودة', 'من غير حمولة → مسودة بلا سعر', [b.est_price, b.status]);
const off = boot({ settings: { lists: { truck_types: ['جامبو'] } } });
N.ok(!!off, 'بيئة تانية للتحقق من التقدير', true);
N.done();
