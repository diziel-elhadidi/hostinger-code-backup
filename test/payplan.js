'use strict';
// خطة السداد ١٠/٥٠/٤٠ + بوابة العربون + قواعد الإلغاء (قرار محمد 2026-12-17)
const path = require('path'), fs = require('fs'), os = require('os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-'));
process.env.DATA_DIR = DIR; fs.mkdirSync(path.join(DIR, 'files'), { recursive: true });
const D = require('../db'); const db = D.db; const PP = require('../payplan');
const T = { pass: 0, fail: [] }; const ok = (n, c, x) => { if (c) T.pass++; else T.fail.push(n + (x ? ' :: ' + x : '')); };
const mk = (code, price, date) => db.prepare('INSERT INTO operations(code,status,agreed_price,start_date) VALUES(?,?,?,?)').run(code, 'جديدة', price, date);

mk('OP-PP-1', 10000, '2026-12-20');
const plan = PP.planFor('OP-PP-1');
ok('الخطة تلات دفعات', plan.length === 3, JSON.stringify(plan.map(x => x.key)));
ok('النسب ١٠/٥٠/٤٠', plan.map(x => x.pct).join('/') === '10/50/40', JSON.stringify(plan.map(x => x.pct)));
ok('المبالغ ١٠٠٠/٥٠٠٠/٤٠٠٠', plan.map(x => x.amount).join('/') === '1000/5000/4000', JSON.stringify(plan.map(x => x.amount)));
ok('كلها مستحقة', plan.every(x => x.status === 'مستحقة'));
ok('لها تاريخ استحقاق', plan.every(x => !!x.due_at));

ok('البوابة بتمنع قبل العربون', PP.canStart('OP-PP-1').ok === false);
let threw = null;
try { D.update('operations', 'OP-PP-1', { status: 'جاري التنفيذ' }, { username: 't', role: 'admin' }); } catch (e) { threw = e; }
ok('تحديث الحالة بيترفض من غير عربون (402)', !!threw && threw.status === 402, threw && threw.message);
ok('الحالة فضلت جديدة', db.prepare('SELECT status FROM operations WHERE code=?').get('OP-PP-1').status === 'جديدة');

PP.mark(plan[0].id, 'مدفوعة', { paid_amount: 1000, method: 'كاش' });
ok('بعد دفع العربون البوابة تفتح', PP.canStart('OP-PP-1').ok === true);
D.update('operations', 'OP-PP-1', { status: 'جاري التنفيذ' }, { username: 't', role: 'admin' });
ok('التحديث نجح بعد العربون', db.prepare('SELECT status FROM operations WHERE code=?').get('OP-PP-1').status === 'جاري التنفيذ');

mk('OP-PP-2', 10000, '2026-12-21');
let p2 = PP.planFor('OP-PP-2'); PP.mark(p2[0].id, 'مدفوعة', { paid_amount: 1000 });
const c2 = PP.cancel('OP-PP-2', { by: 'client', hours_to_load: 30 });
ok('إلغاء العميل قبل ٢٤ ساعة → مردود', c2.state === 'مردود', JSON.stringify(c2));

mk('OP-PP-3', 10000, '2026-12-22');
let p3 = PP.planFor('OP-PP-3'); PP.mark(p3[0].id, 'مدفوعة', { paid_amount: 1000 });
const c3 = PP.cancel('OP-PP-3', { by: 'client', hours_to_load: 2 });
ok('إلغاء العميل أقل من ٢٤ ساعة → رصيد', c3.state === 'رصيد', JSON.stringify(c3));
ok('الرصيد اتسجل في dz_party_credit', db.prepare('SELECT COUNT(*) n FROM dz_party_credit WHERE op_code=?').get('OP-PP-3').n === 1);

mk('OP-PP-4', 10000, '2026-12-23');
let p4 = PP.planFor('OP-PP-4'); PP.mark(p4[0].id, 'مدفوعة', { paid_amount: 1000 });
const c4 = PP.cancel('OP-PP-4', { by: 'diziel', reason: 'مفيش عربية' });
ok('إلغاء ديزل → مردود كاش', c4.state === 'مردود', JSON.stringify(c4));

console.log('PASS: ' + T.pass + '   FAIL: ' + T.fail.length);
for (const f of T.fail) console.log('  ✗ ' + f);
if (!T.fail.length) console.log('كل الاختبارات نجحت');
