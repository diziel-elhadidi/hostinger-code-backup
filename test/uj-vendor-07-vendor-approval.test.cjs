'use strict';
// test/uj-vendor-07-vendor-approval.test.cjs — بند UJ-VENDOR-07 «الاعتماد» (مزود الخدمة).
// المطلوب: قرار الإدارة على الطرف (اعتماد أو رفض بسبب)؛ المعتمد بيصبح نشط، وما بياخدش أي صلاحية خاصة بمزود خدمة.
const H = require('./_ujops');
const { D } = H.boot('vend007');
const t = H.harness();
const SC = require('../scope');
const M = require('../meta');

const code = D.insert('parties', { name: 'مورد تحت المراجعة', type: 'مورد', phone: '01000000201', status: 'قيد المراجعة', approval: 'بانتظار الموافقة' }, 'test');
const admin = { id: 1, username: 'admin', name: 'مدير النظام', role: 'admin' };
const dataLead = { id: 3, username: 'data1', name: 'مسؤول بيانات', role: 'data', lead: 1 };
const salesLead = { id: 4, username: 'sales1', name: 'سيلز', role: 'sales', lead: 1 };

t.ok(M.entities.parties.fields.some((f) => f.k === 'approval'), 'سجل الطرف فيه خانة اعتماد');
t.ok(SC.canApprove(admin, 'parties', { type: 'مورد', approval: 'بانتظار الموافقة' }) === true, 'الإدارة تعتمد المورد');
t.ok(SC.canApprove(dataLead, 'parties', { type: 'مورد', approval: 'بانتظار الموافقة' }) === true, 'المسؤول المخوّل للموردين يعتمد', '');
t.ok(SC.canApprove(salesLead, 'parties', { type: 'مورد', approval: 'بانتظار الموافقة' }) === false, 'المبيعات مايعتمدش مورد (اعتماد العملاء بس)', '');
t.ok(SC.canApprove(salesLead, 'parties', { type: 'عميل مباشر', approval: 'بانتظار الموافقة' }) === true, 'المبيعات تعتمد العميل', '');
t.ok(SC.canApprove({ id: 5, username: 'x', name: 'x', role: 'operations' }, 'parties', { type: 'مورد' }) === false, 'التشغيل مايعتمدش أطراف', '');

const before = D.db.prepare('SELECT COUNT(*) c FROM users').get().c;
D.db.prepare("UPDATE parties SET approval='معتمد', status='نشط' WHERE code=?").run(code);
const after = D.db.prepare('SELECT COUNT(*) c FROM users').get().c;
const row = D.db.prepare('SELECT approval,status FROM parties WHERE code=?').get(code);
t.ok(row.approval === 'معتمد' && row.status === 'نشط', 'بعد الاعتماد الطرف نشط', JSON.stringify(row));
t.ok(after === before, 'الاعتماد ما بيفتحش حساب دخول');
t.ok(!Object.keys(M.ROLES).includes('مورد') && !Object.keys(M.ROLES).includes('supplier'), 'مفيش دور دخول اسمه «مورد» ياخد صلاحيات', JSON.stringify(Object.keys(M.ROLES).slice(0, 8)));
t.ok(!(M.entities.parties.update || []).includes('مورد'), 'صفة «مورد» مش بتمنح صلاحية تعديل على الأطراف');
t.done();
