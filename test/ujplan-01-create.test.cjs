'use strict';
// UJ-PLAN-1 — إنشاء خطة نقل في حساب العميل
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();

const a = p.create('CL01', PLAN, 'client1');
ok(a.id > 0, 'الخطة اتعملت وليها رقم');
ok(a.from_place === PLAN.from_place && a.to_place === PLAN.to_place, 'المسار محفوظ زي ما اتكتب');
ok(a.status === 'متسعّرة', 'الخطة بتتسعّر أول ما تتحفظ', a.status);
ok(p.list('CL01').length === 1, 'بتظهر في قايمة صاحب الحساب');
ok(p.list('CL02').length === 0, 'مش بتظهر لحساب عميل تاني');
ok(p.get('CL02', a.id) === null, 'عميل تاني ميقدرش يفتحها بالرقم');
throws(() => p.create('CL01', { from_place: 'العاشر', to_place: 'العاشر', tons: 5 }), 'نفس مكان التحميل والتسليم بيترفض');
throws(() => p.create('CL01', { from_place: '', to_place: 'الإسكندرية', tons: 5 }), 'من غير مسار بيترفض');
throws(() => p.create('CL01', Object.assign({}, PLAN, { tons: -3 })), 'حمولة سالبة بتترفض');
finish();
