'use strict';
// UJ-PLAN-11 — نسخ وتعديل خطة
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', PLAN, 'c');
const cp = p.copy('CL01', a.id, 'c');
ok(cp.id !== a.id && cp.name === a.name + ' (نسخة)', 'النسخة رقم جديد واسم واضح', cp.name);
ok(cp.est_price === a.est_price && cp.locked === false, 'النسخة مفتوحة وبنفس السعر');
const up = p.update('CL01', cp.id, { tons: 25 }, 'c');
ok(up.tons === 25 && up.est_price === 2500, 'التعديل بيغير الحمولة والسعر');
ok(p.get('CL01', a.id).tons === 20, 'التعديل على النسخة ملمسش الأصل');
const used = p.create('CL01', PLAN, 'c');
p.order('CL01', used.id, {}, 'c');
const cp2 = p.copy('CL01', used.id, 'c');
ok(cp2.locked === false && cp2.status === 'متسعّرة', 'نسخة الخطة المستخدمة بتبقى مفتوحة');
throws(() => p.update('CL01', used.id, { tons: 30 }), 'تعديل الخطة المستخدمة بيترفض');
finish();
