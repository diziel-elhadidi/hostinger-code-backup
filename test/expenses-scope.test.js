'use strict';
// قرار 154711084 #13 (2026-12-16): المصروف العام (بلا عربية) للمالك والمحاسب بس.
// التعريف المعتمد: «عام» = expenses.truck فاضي — الرابط الهيكلي الوحيد في الجدول.
const DIR = require('./_harness').prepare('exps');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const D = require('../db');
const SC = require('../scope');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const ins = (t, o) => { const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name)); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length) return null; return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])); };

ins('users', { id: 501, username: 'ownerz', name: 'المالك', role: 'admin', active: 1 });
ins('users', { id: 502, username: 'salesz', name: 'سيلز', role: 'sales', active: 1 });
ins('owner_accounts', { username: 'ownerz', decision_txt: 'اختبار', set_by: 'test', at: new Date().toISOString() });
const uOwner = { id: 501, username: 'ownerz', role: 'admin' };
const uSales = { id: 502, username: 'salesz', role: 'sales' };
const uAcc = { id: 503, username: 'accz', role: 'accountant' };
const general = { code: 'EX-G', truck: '', amount: 500 };
const onTruck = { code: 'EX-T', truck: 'TR-1', amount: 700 };

ok('١ المحاسب يشوف المصروف العام', SC.see('expenses', general, uAcc) === true);
ok('٢ السيلز مش شايف المصروف العام', SC.see('expenses', general, uSales) === false);
ok('٣ المالك يشوف المصروف العام', SC.see('expenses', general, uOwner) === true);
ok('٤ السيلز لسه شايف المصروف المربوط بعربية', SC.see('expenses', onTruck, uSales) === true);
ok('٥ المحاسب لسه شايف المصروف المربوط بعربية', SC.see('expenses', onTruck, uAcc) === true);

if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK expenses-scope 5 checks');
