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
ok('٦ المدير المالي شايف القايمة بس مش المرتبات', caps({ role: 'fin_mgr' }).team === true && caps({ role: 'fin_mgr' }).pay === false, JSON.stringify(caps({ role: 'fin_mgr' })));
ok('٧ الأدمن لسه شايف القايمة', caps({ role: 'admin' }).team === true);
ok('٨ المحاسب لسه شايف حضوره لنفسه', caps({ role: 'accountant', employee: 'EM-1' }).self === true);
ok('٩ مسؤول شؤون الموظفين لسه شايف القايمة', caps({ role: 'accountant', hr_officer: true }).team === true);

// #٢٠ (قرار 154711084): المرتبات للمالك بس
const D = require('../db');
const ins = (t2, o) => { const have = new Set(D.db.prepare('PRAGMA table_info("' + t2 + '")').all().map(r => r.name)); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length) return null; return D.db.prepare('INSERT INTO "' + t2 + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])); };
ins('users', { id: 401, username: 'ownerx', name: 'المالك', role: 'admin', active: 1 });
ins('users', { id: 402, username: 'adminx', name: 'أدمن عادي', role: 'admin', active: 1 });
ins('owner_accounts', { username: 'ownerx', decision_txt: 'اختبار', set_by: 'test', at: new Date().toISOString() });
const uOwner20 = { id: 401, username: 'ownerx', role: 'admin' };
const uAdmin20 = { id: 402, username: 'adminx', role: 'admin' };
ok('١٠ المالك يشوف المرتبات', caps(uOwner20).pay === true);
ok('١١ المالك يعدّل بيانات الرواتب', caps(uOwner20).pay_set === true);
ok('١٢ المحاسب مش شايف المرتبات', caps({ role: 'accountant', employee: 'EM-1' }).pay === false);
ok('١٣ أدمن غير مالك مش شايف المرتبات', caps(uAdmin20).pay === false);
ok('١٤ أدمن غير مالك مش بيعدّل الرواتب', caps(uAdmin20).pay_set === false);
// قرار 2026-12-16: pay_viewers — المرتبات وقايمة الموظفين لحسابات بعينها من غير صفة المالك
D.setSetting('pay_viewers', ['melhadidi', 'melhadidi93@gmail.com']);
const uPv = { id: 601, username: 'melhadidi', role: 'admin' };
const uPv2 = { id: 602, username: 'melhadidi93@gmail.com', role: 'admin' };
const uPlain = { id: 603, username: 'someone', role: 'admin' };
ok('١٥ الحساب في pay_viewers بيشوف المرتبات', caps(uPv).pay === true);
ok('١٦ الحساب في pay_viewers بيعدّل الرواتب', caps(uPv).pay_set === true);
ok('١٧ الحساب في pay_viewers بيشوف قايمة الموظفين', caps(uPv).team === true);
ok('١٨ التاني في القايمة زي الأول', caps(uPv2).pay === true && caps(uPv2).team === true);
ok('١٩ أدمن بره القايمة مش شايف المرتبات', caps(uPlain).pay === false);
ok('٢٠ المحاسب لسه مش شايف المرتبات', caps({ role: 'accountant', username: 'accz' }).pay === false);
ok('٢١ اللي في pay_viewers مش مالك — باقي الشاشات زي ما هي', require('../backupx').isOwner(uPv) === false);
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK hr-caps 21 checks');
