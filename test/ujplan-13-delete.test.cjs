'use strict';
// UJ-PLAN-13 — حذف خطة غير مستخدمة
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, audited } = boot();
const a = p.create('CL01', PLAN, 'c');
const b = p.create('CL01', Object.assign({}, PLAN, { to_place: 'طنطا' }), 'c');
ok(p.remove('CL01', b.id, 'c').ok, 'الخطة غير المستخدمة اتمسحت');
ok(p.list('CL01').length === 1, 'فضلت خطة واحدة');
ok(audited.some(x => x.action === 'plan_delete'), 'المسح مسجل في التدقيق');
p.order('CL01', a.id, {}, 'c');
throws(() => p.remove('CL01', a.id, 'c'), 'المستخدمة مرفوض مسحها');
throws(() => p.remove('CL02', b.id, 'c'), 'عميل تاني ميقدرش يمسح');
finish();
