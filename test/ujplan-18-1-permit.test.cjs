'use strict';
// UJ-PLAN-18.1 — تصريح ناقص أو منتهي
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const none = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح نقل' }), 'c');
const a1 = p.checkRisks('CL01', none.id, 'c').alerts;
ok(a1.some(x => x.kind === 'تصريح' && /مفيش تاريخ/.test(x.text)), 'تصريح مطلوب من غير تاريخ → تحذير');
const exp = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح مصنع', permit_exp: '2026-12-10' }), 'c');
ok(p.checkRisks('CL01', exp.id, 'c').alerts.some(x => x.level === 'خطر'), 'تصريح منتهي → خطر');
const soon = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح ميناء', permit_exp: '2026-12-24' }), 'c');
ok(p.checkRisks('CL01', soon.id, 'c').alerts.some(x => /هينتهي/.test(x.text)), 'تصريح هينتهي خلال أسبوع → تحذير');
const okp = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'لا تصاريح' }), 'c');
ok(p.checkRisks('CL01', okp.id, 'c').alerts.length === 0, 'من غير تصاريح مفيش تنبيه');
finish();
