'use strict';
// UJ-PLAN-10 — قوالب لكل نوع بضاعة
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-10');
const { boot } = require('./ujplan-harness.cjs');
const { p } = boot();
const t = p.templates();
N.ok(Array.isArray(t) && t.length >= 3, 'قوالب مزروعة لكل نوع بضاعة', t.length);
const types = [...new Set(t.map((x) => x.cargo_type))];
N.ok(types.length >= 3, 'أكتر من نوع بضاعة ليه قالب', types);
const one = p.applyTemplate(types[0]);
N.ok(!!one && one.cargo_type === types[0] && one.fields && Object.keys(one.fields).length > 0, 'القالب بيرجّع حقول جاهزة للنوع', one);
N.ok(p.applyTemplate('نوع مش موجود') === null, 'نوع من غير قالب بيرجّع فاضي', p.applyTemplate('نوع مش موجود'));
const byType = p.templates(types[0]);
N.ok(byType.length >= 1 && byType.every((x) => x.cargo_type === types[0]), 'الفلترة بنوع البضاعة شغالة', byType.length);
N.done();
