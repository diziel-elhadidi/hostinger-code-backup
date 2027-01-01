'use strict';
// UJ-PLAN-5 — تحويل الخطة لطلب بضغطة واحدة
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, offers, audited } = boot();
const a = p.create('CL01', PLAN, 'c');
const r = p.order('CL01', a.id, {}, 'client1');
ok(r.offer === 'OF1', 'الطلب اتعمل');
ok(offers[0].client === 'CL01' && offers[0].from_place === PLAN.from_place && offers[0].to_place === PLAN.to_place, 'الطلب واخد المسار من الخطة');
ok(offers[0].status === 'جديد' && offers[0].source === 'تطبيق', 'الطلب داخل بحالة جديد ومن التطبيق');
ok(/خطة نقل #/.test(offers[0].notes || ''), 'الطلب مكتوب عليه رقم الخطة', offers[0].notes);
ok(r.plan.status === 'مستخدمة' && r.plan.locked === true, 'الخطة اتقفلت بعد الاستخدام');
throws(() => p.order('CL01', a.id, {}, 'c'), 'نفس الخطة ميتنفعش تتحول لطلب تاني');
ok(audited.some(x => x.action === 'plan_order'), 'التحويل مسجل في التدقيق');
finish();
