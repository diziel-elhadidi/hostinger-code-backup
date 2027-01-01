'use strict';
// UJ-PROJ-01-3 — مين بينشئ المشروع: كل الموظفين ينشئوا، والحذف للأدمن بس
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-01-3');
const M = N.req('meta');
const P = M.entities.projects;
const ALL = M.ALL;
N.ok(Array.isArray(P.create) && P.create.length === ALL.length && ALL.every((r) => P.create.includes(r)), 'الإنشاء متاح لكل الأدوار', P.create);
N.ok(Array.isArray(P.del) && P.del.length === 1 && P.del[0] === 'admin', 'الحذف للأدمن بس', P.del);
N.ok(Array.isArray(P.update) && ALL.every((r) => P.update.includes(r)), 'التعديل متاح لكل الأدوار', P.update);
const PM = M.entities.project_members;
N.ok(Array.isArray(PM.create) && PM.create.includes('reviewer'), 'إضافة عضو مشروع متاحة للمراجع كمان', PM.create);
N.done();
