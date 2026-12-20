'use strict';
// UJ-PLAN-10 — قوالب لكل نوع بضاعة
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const all = p.templates();
ok(all.length >= 5, 'قوالب افتراضية متزرعة', String(all.length));
const cold = p.templates('مبردة');
ok(cold.length >= 1 && cold[0].fields.truck_type === 'تريلا مبردة', 'قالب البضاعة المبردة بيقترح تريلا مبردة');
const frozen = p.templates('مجمد');
ok(frozen.length >= 1 && frozen[0].fields.notes, 'قالب المجمد فيه ملاحظة تبريد');
const t = p.applyTemplate('حاويات');
ok(t && t.template_id > 0 && t.fields.truck_type === 'تريلا حاويات', 'تطبيق القالب بيرجع الحقول جاهزة');
ok(p.applyTemplate('بضاعة مش موجودة') === null, 'نوع بضاعة من غير قالب بيرجع فاضي');
const a = p.create('CL01', Object.assign({}, PLAN, t.fields, { cargo_type: 'حاويات', template_id: t.template_id }), 'c');
ok(a.template_id === t.template_id, 'الخطة بتتسجل بقالبها');
finish();
