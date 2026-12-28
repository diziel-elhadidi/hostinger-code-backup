'use strict';
// UJ-PROJ-04-1 — الأدوار المطلوبة على المشروع: قايمة أدوار المشروع + صلاحيات العضو
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-04-1');
const M = N.req('meta');
const roles = (M.FIXED && M.FIXED.project_roles) || [];
N.ok(roles.length === 9, 'قايمة أدوار المشروع ٩ أدوار', roles);
N.ok(roles.includes('مدير مشروع') && roles.includes('مشتريات') && roles.includes('حسابات'), 'فيها مدير مشروع ومشتريات وحسابات', roles);
const perms = (M.FIXED && M.FIXED.project_member_perms) || [];
N.ok(perms.length === 5 && perms.includes('trips') && perms.includes('money') && perms.includes('requests'), 'صلاحيات العضو: trips/money/tasks/requests/bols', perms);
const PM = M.entities.project_members;
const role = PM.fields.find((x) => x.k === 'role');
N.ok(role && role.opts === 'project_roles' && role.def === 'مدير مشروع', 'حقل الدور على المشروع من نفس القايمة', role);
const pr = PM.fields.find((x) => x.k === 'perms');
N.ok(pr && /trips/.test(String(pr.hint || '')) && /فاضية/.test(String(pr.hint || '')), 'الصلاحيات فاضية = كل اللي الدور يسمح بيه', pr && pr.hint);
const rr = M.entities.projects.fields.find((x) => x.k === 'roles_required');
N.ok(!!rr && /أدوار فريق العميل/.test(String(rr.hint || '')), 'المشروع نفسه بيعلن الأدوار المطلوبة', rr && rr.hint);
N.done();
