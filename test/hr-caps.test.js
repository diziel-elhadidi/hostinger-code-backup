'use strict';
// قرار محمد #١٥ (154711084، 2026-12-16): قايمة الموظفين وحضور الفريق للمديرين بس.
// المدير بيتحوّل لدور قسمه وقت الدخول مع lead=true — فالتغيير لازم يحافظ على team للمديرين ويقفلها على المحاسب والمدير المالي.
const DIR = require('./_harness').prepare('hrc');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const HR = require('../hr');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const caps = (u) => { const c = HR.caps(u); return c || {}; };

ok('١ مدير المبيعات (sales + lead) لسه شايف القايمة', caps({ role: 'sales', lead: true }).team === true);
ok('٢ مدير التشغيل (operations + lead) لسه شايف القايمة', caps({ role: 'operations', lead: true }).team === true);
ok('٣ مدير الأسطول (data + lead) لسه شايف القايمة', caps({ role: 'data', lead: true }).team === true);
ok('٤ مدير الحسابات (accountant + lead) لسه شايف القايمة', caps({ role: 'accountant', lead: true }).team === true);
ok('٥ المحاسب العادي مش شايف القايمة', caps({ role: 'accountant' }).team === false);
ok('٦ المدير المالي مش شايف القايمة', caps({ role: 'fin_mgr' }).team === false);
ok('٧ الأدمن لسه شايف القايمة', caps({ role: 'admin' }).team === true);
ok('٨ المحاسب لسه شايف حضوره لنفسه', caps({ role: 'accountant', employee: 'EM-1' }).self === true);
ok('٩ مسؤول شؤون الموظفين لسه شايف القايمة', caps({ role: 'accountant', hr_officer: true }).team === true);

if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK hr-caps 9 checks');
