'use strict';
// UJ-PROJ-01 — مشروع العميل: الكيان والحقول الأساسية في ميتا
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-01');
const M = N.req('meta');
const P = M.entities.projects;
const f = (k) => (P && P.fields ? P.fields.find((x) => x.k === k) : null);
N.ok(!!P, 'كيان المشاريع مسجّل', !!P);
N.ok(P.prefix === 'PJ', 'بادئة الكود PJ', P && P.prefix);
N.ok(!!f('name') && f('name').req === true, 'اسم المشروع إجباري', f('name'));
const cl = f('client');
N.ok(!!cl && cl.t === 'ref' && cl.ref === 'parties', 'المشروع مربوط بطرف (parties)', cl);
N.ok(!!cl && Array.isArray(cl.refTypes) && cl.refTypes.includes('عميل مباشر') && cl.refTypes.includes('عميل باطن'), 'العميل من نوع عميل مباشر/باطن', cl && cl.refTypes);
N.ok(!!f('manager') && f('manager').ref === 'employees', 'مسؤول المشروع موظف', f('manager'));
N.ok(!!f('details') && f('details').t === 'textarea', 'وصف المشروع موجود', f('details'));
N.ok(!!f('created_by_name'), 'عمود «أنشأه» موجود', !!f('created_by_name'));
N.done();
