'use strict';
// UJ-PLAN-18.3 — مادة ممنوعة
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
ok(p.bannedList().length === 7, 'قايمة افتراضية بـ٧ مواد', String(p.bannedList().length));
throws(() => p.create('CL01', Object.assign({}, PLAN, { cargo: 'بنزين ٩٢' }), 'c'), 'بنزين بيترفض');
throws(() => p.create('CL01', Object.assign({}, PLAN, { cargo_type: 'أسطوانات غاز' }), 'c'), 'أسطوانات غاز بتترفض');
ok(p.create('CL01', Object.assign({}, PLAN, { cargo: 'سيراميك' }), 'c').id > 0, 'بضاعة عادية بتعدي');
const custom = boot({ settings: { lists: { truck_types: ['جامبو'] }, banned_materials: ['أسبستوس'] } });
throws(() => custom.p.create('CL01', Object.assign({}, PLAN, { cargo: 'أسبستوس' }), 'c'), 'القايمة بتتقرا من الإعدادات');
ok(custom.p.bannedList().length === 1, 'قايمة الإعدادات بدلت الافتراضية');
throws(() => p.create('CL01', Object.assign({}, PLAN, { cargo: 'سولار' }), 'c'), 'كلمة ممنوعة جوه الأقواس بتتمسك (سولار)');
finish();
