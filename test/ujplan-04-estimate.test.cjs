'use strict';
// UJ-PLAN-4 — سعر تقديري فوري على الخطة
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', PLAN, 'c');
ok(a.est_price === 2000, 'السعر التقديري محفوظ على الخطة (٢٠ طن × ١٠٠)', String(a.est_price));
ok(a.est_per_ton === 100 && a.est_km === 220, 'سعر الطن والمسافة محفوظين');
ok(!!a.est_at, 'وقت التسعير مسجل');
const b = p.create('CL01', { from_place: 'العاشر', to_place: 'طنطا' }, 'c');
ok(b.status === 'مسودة' && b.est_price == null, 'خطة من غير حمولة بتتحفظ مسودة من غير سعر', b.status);
ok(/حمولة/.test(b.est_note || ''), 'وفيها سبب إنها مش متسعّرة', b.est_note);
const up = p.update('CL01', b.id, { tons: 12, truck_type: 'جامبو' }, 'c');
ok(up.est_price === 1200 && up.status === 'متسعّرة', 'التعديل بيعيد التسعير فورًا', String(up.est_price));
// نوع عربيته بتتسعّر بالمعاينة: السعر مش رقم — الرسالة تقول كده بدل «مش قادر أسعّر»
const onreq = boot({ onRequest: true });
const z = onreq.p.create('CL01', Object.assign({}, PLAN, { truck_type: 'ونش / رافعة' }), 'c');
ok(z.est_price == null && /معاينة/.test(z.est_note || ''), 'نوع بيتسعّر بالمعاينة → سبب واضح مش رقم', z.est_note);
finish();
