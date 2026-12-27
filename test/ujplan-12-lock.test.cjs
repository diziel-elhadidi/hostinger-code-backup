'use strict';
// UJ-PLAN-12 — الخطة المستخدمة تتقفل ولا تتمسح
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', PLAN, 'c');
ok(a.locked === false, 'الخطة الجديدة مفتوحة');
p.order('CL01', a.id, {}, 'c');
const used = p.get('CL01', a.id);
ok(used.locked === true && used.status === 'مستخدمة', 'اتقفلت بعد أول طلب');
ok(used.can_edit === false && used.can_delete === false && used.can_order === false, 'الواجهة بتعرف إنها مقفولة');
throws(() => p.update('CL01', a.id, { tons: 40 }), 'التعديل مرفوض');
throws(() => p.remove('CL01', a.id), 'المسح مرفوض');
{ const still = p.get('CL01', a.id); ok(!!still && still.id === a.id && still.locked === true && still.status === 'مستخدمة', 'الخطة لسه موجودة ومقفولة بعد محاولتي التعديل والمسح', still && { id: still.id, s: still.status }); }
finish();
